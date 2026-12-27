import { statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, nativeImage, nativeTheme, net, protocol, screen, session, shell } from 'electron'
import { windowTitle } from '@shared/app-info'
import { currentFromArgv, pathsFromArgv } from '@shared/argv'
import { isBatch, parseBatchArgs } from '@shared/batch-args'
import { formatOf, isSupported, SUPPORTED_EXTENSIONS } from '@shared/formats'
import { BUILTIN_SPEC, BUILTIN_UTILITIES, countOutcomes, forbiddenArg, REMOVE_ALL_ARGS, SHOW_ALL_ARGS, skipReason, type UtilityRef, type UtilitySpec, type UtilityTarget } from '@shared/utilities'
import { agentName } from '@shared/xmp-history'
import { isTrackFile, TRACK_EXTENSIONS, trackPreviewSvg, withTrackColors } from '@shared/track'
import { EXIFTOOL_DOWNLOAD_URL, exiftoolCandidates } from '@shared/exiftool-places'
import { cameraKey, clockText, takesClock, withClock, type Clocks } from '@shared/clock'
import { clockWritePlan, type ClockPlan } from '@shared/clock-write'
import { assignAddress, assignAltitude, assignCoords, assignTarget, pastePhotoData, photoCounts, photosAt, photosToSave, isModified, refetchAfterMove, shiftCoords } from '@shared/edits'
import { checkedAltitude, ELEVATION_BATCH, needsAltitude, pointsWithoutAltitude } from '@shared/elevation'
import { formatDuration } from '@shared/duration'
import { pointKey, pointsWithoutAddress } from '@shared/geocode'
import { RetryBook } from '@shared/retry'
import { makeTranslate, type Strings, type Translate } from '@shared/i18n'
import {
  IPC,
  parseThumbUrl,
  THUMB_SCHEME,
  validRemovePhotos,
  validSetCoords,
  validSetDirection,
  validSetClock,
  type FolderData,
  type InitData,
  type PasteData,
  type PhotosChanged,
  type SaveState,
  type StripFilter,
  type StripPosition,
  type VideoSound,
  type WindowAction,
  validWindowAction,
  type UiState,
  validUiState,
  validViewState,
  type AboutInfo,
  type BatchState,
  type ViewState,
  type TrackForMap,
  type PlaceMenuKind
} from '@shared/ipc'
import { parsePaste, wikipediaCoords, wikipediaRequest } from '@shared/smart-paste'
import { addressText, formatCoords, type FileMeta, type LatLon, type Photo } from '@shared/photo'
import { canShowOnMap, contextItems, dataItem, hasData, GRID_THUMB, validGridThumb, validStripThumb } from '@shared/context-menu'
import { UndoHistory, type UndoKind } from '@shared/undo'
import { addRecentPlace, addressName, removeRecentPlace, type Place } from '@shared/search'
import { addRecent, idsByPath, removeRecent, samePath } from '@shared/recent'
import { afterRemoval, displayName, EMPTY_PROJECT, isEmptyProject, parentOf, renumber, titleFolder, type Project, withAdded, withRemoved, withReturned } from '@shared/project'
import { mapSources, type Settings } from '@shared/settings'
import { windowOnScreen } from '@shared/window-place'
import { ExifTool, exiftoolVersion, workersFor } from './exiftool'
import { fileMetaOf, filesOfItem, itemName, joinPairs, pathsOf, shownSource, splitPair, type Entry } from './raw-jpeg'
import { hasSubfolders, scanFiles, scanFolder, type PhotoSource, type ScannedFolder } from './folder'
import { listLanguages, loadStrings } from './locales'
import { AUTO_LANGUAGE, resolveLanguage } from '@shared/language'
import { log, setupLog } from './logger'
import { buildContextMenu, buildMenu, buildPlaceMenu, MENU_ID, utilityItemId, type MenuData } from './menu'
import { clearOutput, removeMotionVideo, runOnFile, writeOutput, type FileResult } from './utilities'
import { runStep, savePhotos, type SaveFailure } from './save'
import { PlaceSearch } from './search'
import { addUserSetting, defaultSettings, DefaultSettingsError, ensureUserSettingsFile, formatProblem, loadSettings, refreshDefaults, removeUserSetting, setUserSetting } from './settings'
import { readState, writeState, type AppState, type Session } from './state'
import { runBatch, type BatchOptions } from './batch'
import { ElevationService } from './elevation'
import { Geocoder } from './geocode'
import { ThumbnailService } from './thumbnails'
import { canWriteIn, installExiftool } from './exiftool-install'
import { checkForUpdates, installAndRestart, isInstalled } from './updates'
import { faqUrl, releasePageUrl, REPO_URL, type UpdateState } from '@shared/updates'
import sharp from 'sharp'
import { byteRange, serveVideoFile } from './media'
import { Eggs, parseEggUrl } from './eggs'
import type { FoundEgg } from '@shared/eggs'

// Must happen before `ready`: thumbnails are served to the window by this scheme.
protocol.registerSchemesAsPrivileged([
  // corsEnabled: the window fetches the full image of the photo view's zoom (tz.md, § 4.14.1).
  { scheme: THUMB_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }
])

const dev = !app.isPackaged
const resourcesDir = dev ? app.getAppPath() : process.resourcesPath
const paths = {
  defaults: join(resourcesDir, 'config', 'settings.json'),
  schema: join(resourcesDir, 'schemas', 'settings.schema.json'),
  locales: join(resourcesDir, 'locales'),
  eggs: join(resourcesDir, 'eggs'),
  user: join(app.getPath('userData'), 'settings.json'),
  state: join(app.getPath('userData'), 'state.json'),
  logs: join(app.getPath('userData'), 'logs')
}

/** The project on the strip (tz.md, § 3.1); `photos`, `sources` and `fileMeta` go by photo id. */
interface OpenFolder {
  data: FolderData
  sources: PhotoSource[]
  /** Coordinates and address as they are in the files: what "modified" is compared with, the log's "old". */
  fileMeta: FileMeta[]
  /** The folder (with its subfolders choice, § 3.2), added files, files taken off the strip. */
  project: Project
}

function entriesOf(folder: OpenFolder | null): Entry[] {
  if (!folder) return []
  return folder.data.photos.map((photo, id) => ({ photo, source: folder.sources[id]!, fileMeta: folder.fileMeta[id]! }))
}

function entriesOfScan(scanned: ScannedFolder): Entry[] {
  return scanned.photos.map((photo, id) => ({
    photo,
    source: scanned.sources[id]!,
    fileMeta: fileMetaOf(photo)
  }))
}

/** The photos with the corrections of their cameras' clocks (tz.md, § 3.9.8). */
function withClocks(entries: readonly Entry[], clocks: Clocks): Entry[] {
  return entries.map((e) => ({ ...e, photo: withClock(e.photo, clocks) }))
}

/** Lower-case paths of the files on the strip, with both of RAW+JPEG pairs (§ 3.4) and the MOV of live ones (§ 3.3.7). */
function filesOf(entries: readonly Entry[]): Set<string> {
  const set = new Set<string>()
  for (const e of entries) {
    for (const { source } of filesOfItem(e.photo, e.source)) {
      set.add(source.path.toLowerCase())
      if (source.live?.kind === 'pair') set.add(source.live.video.path.toLowerCase())
    }
  }
  return set
}

/** Whether the item is of this file, or has it in its pair (§ 3.4). */
function hasFile(e: Entry, path: string): boolean {
  return pathsOf(e).some((p) => samePath(p, path))
}

/**
 * exiftool processes for the open project (tz.md, § 3.10): as many as its files call for — they
 * read it again (Refresh, adding) and give the previews of RAW while the strip scrolls. A smaller
 * project closes the extra ones.
 */
function fitWorkers(): void {
  exiftool.setWorkers(workersFor(current?.data.photos.length ?? 0))
}

/** Makes the project on the strip of these photos (ids already in order). */
function projectOf(entries: readonly Entry[], project: Project, selected: number | null): OpenFolder {
  return {
    // Track colours follow the order of tracks in the strip (tz.md, § 3.9.5).
    data: { folder: titleFolder(project), photos: withTrackColors(entries.map((e) => e.photo), settings.tracks.colors.length), generation, selected },
    sources: entries.map((e) => e.source),
    fileMeta: entries.map((e) => e.fileMeta),
    project
  }
}

let settings: Settings
/** Languages there are locale files for (Tools → Language, tz.md, § 2.3). */
let languages: { code: string; name: string }[] = []
/** Tools → Language → Restart: the program starts again once it has really closed. */
let restartOnQuit = false
/** A new version is downloaded or released (tz.md, § 2.5); shown in the status bar. */
let updateState: UpdateState | null = null
/** "Restart" of the update was clicked: install it when the program exits. */
let updateOnQuit = false
/** The language last chosen in Tools → Language in this run; null — none yet. */
let languageChoice: string | null = null
let strings: Strings
let t: Translate
let exiftool: ExifTool
let thumbnails: ThumbnailService
let placeSearch: PlaceSearch
let geocoder: Geocoder
let elevation: ElevationService
/** Modes of the Tools menu (tz.md, §§ 5.5, 5.6); kept between runs. */
/**
 * Photos (by path) whose address or altitude was asked for (tz.md, §§ 5.5, 5.6, 0.49.0): by Get
 * Address / Get Altitude, or because they had one and their coordinates changed. Only these are
 * looked up; another project starts empty.
 */
const wanted = { address: new Set<string>(), altitude: new Set<string>() }

/** The photos of the project that wait for `kind`, as an array for the point helpers. */
function wantedPhotos(kind: 'address' | 'altitude'): Photo[] {
  return current ? current.data.photos.filter((p) => wanted[kind].has(p.path)) : []
}
/** Version reported by exiftool at start (Help → About). */
let exiftoolVer = ''
let win: BrowserWindow | null = null
let current: OpenFolder | null = null
let generation = 0
/** Photos selected in the window (for "Save Selected"). */
let selection = new Set<number>()
let saving = false
/** The window may close: unsaved changes were dealt with (tz.md, § 6.5). */
let closeConfirmed = false
/** An unsaved-changes question is on screen: no second one. */
let asking = false
/** The folder files were last added from (Add Files…, tz.md, § 3.1); kept between runs. */
let addFolder: string | null = null
/** Recent folders, latest first (tz.md, § 3.1); read from the state file once at start. */
let recentFolders: string[] = []
/** Folder and photo of the previous run (tz.md, § 7.1); replaced at exit. */
let lastSession: AppState['lastSession'] = null
/** The project of each folder of Open Recent (tz.md, § 3.1). */
let projects: AppState['projects'] = []
/** Window place, map place and mode of the previous run; updated during this one (tz.md, § 7.1). */
let windowState: AppState['window'] = null
let mapState: AppState['map'] = null
/** The map and strip as the window last reported them. */
let viewState: ViewState | null = null
/** What the window reports: selection, filter, view mode. */
let ui: UiState = { ids: [], current: null, filter: 'all', view: 'map', mapMode: 'pins', grid: false }
/** The search history (tz.md, § 5.3): places found and gone to, latest first. */
let places: Place[] = []
/** Favourite places (tz.md, § 5.3), in the order they were added; kept in the state file. */
let favorites: Place[] = []
/** Photos taken off the strip (Del, tz.md, § 6.6), with their unsaved changes: Ctrl+Z gives them back. */
interface Removal {
  gone: Entry[]
  /** The strip's order, the project and the current photo before it. */
  order: string[]
  project: Project
  current: string | null
}
/** Undo and Redo of the open project (tz.md, § 6.6). */
const history = new UndoHistory<Removal>()
/** Where the strip is (tz.md, § 4.1); kept in the state file. */
let stripPosition: StripPosition = 'bottom'
/** Size of the thumbnails in the grid (tz.md, § 4.17); kept in the state file. */
let gridThumb: number = GRID_THUMB.normal
/** Size of the thumbnails in the strip (tz.md, § 4.1); kept in the state file. */
let stripThumb: number = GRID_THUMB.normal
/** The sound of videos in the photo view (tz.md, § 4.14); kept in the state file at exit. */
let videoSound: VideoSound = { volume: 1, muted: false }
/** The easter eggs (tz.md, § 4.24) and those found, in the order found; kept in the state file. */
let eggs: Eggs | null = null
let foundEggs: FoundEgg[] = []
/** Settings groups once added to the user settings file (AppState.settingsAdded). */
let settingsAdded: string[] = []
/** The default settings of the last run (AppState.settingsDefaults, tz.md, § 8.3). */
let settingsDefaults: Record<string, unknown> | null = null
/** Started with --batch (tz.md, § 10): no main window, the batch and the exit code. */
const batchArgs = isBatch(process.argv.slice(1)) ? parseBatchArgs(process.argv.slice(1), app.getAppPath()) : null
/** The batch window is running: the program state of the main window is not touched. */
let batchOnly = batchArgs !== null
let startupPaths = batchArgs ? [] : pathsFromArgv(process.argv.slice(1), (p) => kindOf(p) !== null, app.getAppPath()).map((p) => resolve(p))
/** `--current` (tz.md, § 3.1): the photo to select among them. */
let startupCurrent = batchArgs ? null : currentFromArgv(process.argv.slice(1))

/**
 * One window (tz.md, 0.35.0): a second start hands its folders and files to the program already
 * running and ends; the batch mode (§ 10) runs on its own and takes no part in this.
 */
const secondInstance = !batchArgs && !app.requestSingleInstanceLock({ paths: startupPaths, current: startupCurrent })
if (secondInstance) app.quit()
else if (!batchArgs) {
  app.on('second-instance', (_e, _argv, _cwd, data) => {
    const { paths: given, current: photo } = (data ?? {}) as { paths?: unknown; current?: unknown }
    const paths = Array.isArray(given) ? given.filter((p): p is string => typeof p === 'string' && p !== '') : []
    const select = typeof photo === 'string' && photo ? photo : null
    // Still starting (the exiftool window, say): they open with the window.
    if (!win) {
      startupPaths.push(...paths)
      startupCurrent = select ?? startupCurrent
      return
    }
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    // As if dropped onto the window (§ 3.1): a folder opens (asking about unsaved changes), files are added.
    if (paths.length) void openPaths(paths, select)
  })
}

/**
 * The recent folders on the taskbar and Start icon (Jump List, tz.md, 0.35.0): a click opens the
 * folder — in the running window (one window) or starting the program. Only in the built program:
 * in development the icon is Electron's.
 */
function updateJumpList(): void {
  if (!app.isPackaged || process.platform !== 'win32') return
  // A quote after a backslash would be escaped: "E:\" for the root of a disk.
  const quoted = (p: string): string => `"${p.replace(/\\$/, '\\\\')}"`
  const result = recentFolders.length
    ? app.setJumpList([
        {
          type: 'custom',
          name: t('start.recent'),
          items: recentFolders.map((folder) => ({
            type: 'task' as const,
            title: basename(folder) || folder,
            description: folder,
            program: process.execPath,
            args: quoted(folder),
            iconPath: process.execPath,
            iconIndex: 0
          }))
        }
      ])
    : app.setJumpList(null)
  if (result !== 'ok') log.warn(`Jump list not set: ${result}`)
}

function kindOf(p: string): 'dir' | 'file' | null {
  try {
    const s = statSync(p)
    return s.isDirectory() ? 'dir' : s.isFile() ? 'file' : null
  } catch {
    return null
  }
}

function isDirectory(p: string): boolean {
  return kindOf(p) === 'dir'
}

/** Settings, language, log and exiftool; false if the program must exit. */
async function startup(): Promise<boolean> {
  let userProblems
  // Settings a newer version no longer has go from the user file first, or it would not pass the
  // schema: map.directionZoom (the sector is shown by its length since 0.43.0, tz.md, § 4.20).
  // The log is not set up yet: what happened goes to it later.
  const removed: string[] = []
  for (const name of ['map.directionZoom']) {
    try {
      if (removeUserSetting(paths.user, name.split('.'))) removed.push(`Setting removed from ${paths.user}: ${name}`)
    } catch (e) {
      removed.push(`Cannot remove setting ${name} from ${paths.user}: ${String(e)}`)
    }
  }
  // Defaults a newer version changed replace the old ones still standing in the user file (tz.md,
  // § 8.3); values the user changed stay.
  try {
    for (const name of refreshDefaults(paths, readState(paths.state).settingsDefaults)) removed.push(`New default in ${paths.user}: ${name}`)
  } catch (e) {
    removed.push(`Cannot renew the defaults in ${paths.user}: ${String(e)}`)
  }
  try {
    ;({ settings, userProblems } = loadSettings(paths))
  } catch (e) {
    const detail = e instanceof DefaultSettingsError ? e.message : String(e)
    dialog.showErrorBox('GeoPhotos', `The default settings of the program are broken.\n\n${detail}`)
    return false
  }

  // The marker look of before 0.37.0, copied into the user file as it was then the default
  // (Open Settings File writes all fields): the new default replaces it, once; own values stay.
  for (const [field, was, now] of [
    ['color', '#00E676', '#EA4335'],
    ['selectedColor', '#FF1744', '#1A73E8'],
    ['size', 40, 28]
  ] as const) {
    const cur = settings.map.markers[field]
    if (typeof cur === 'string' ? cur.toUpperCase() !== was : cur !== was) continue
    try {
      setUserSetting(paths.user, paths.schema, paths.defaults, ['map', 'markers', field], now)
    } catch {
      // Not written now: it is replaced in memory, and tried again at the next start.
    }
    settings = { ...settings, map: { ...settings.map, markers: { ...settings.map.markers, [field]: now } } }
  }

  // Nothing chosen yet ("auto"): the language of Windows, if the program has it (tz.md, § 2.3).
  languages = listLanguages(paths.locales)
  const chosen = settings.language
  settings = { ...settings, language: resolveLanguage(chosen, app.getPreferredSystemLanguages(), languages.map((l) => l.code)) }
  const loaded = loadStrings(paths.locales, settings.language)
  strings = loaded.strings
  t = makeTranslate(strings)
  const missing = loaded.missing

  setupLog(paths.logs, { ...settings.log, console: dev })
  log.info(`GeoPhotos ${app.getVersion()} started; settings: ${paths.user}`)
  for (const line of removed) log.info(line)
  if (chosen === AUTO_LANGUAGE) log.info(`Language: ${settings.language} (Windows: ${app.getPreferredSystemLanguages().join(', ')})`)

  if (userProblems.length) {
    const detail = userProblems.map(formatProblem).join('\n')
    log.warn(`Settings errors, defaults used:\n${detail}`)
    dialog.showMessageBoxSync({
      type: 'warning',
      title: t('error.userSettings.title'),
      message: t('error.userSettings.message'),
      detail,
      buttons: [t('dialog.ok')]
    })
  }
  if (missing) log.warn(t('error.locale', { language: settings.language }))

  const found = await findExiftool(settings.exiftoolPath)
  if (!found) return false
  settings = { ...settings, exiftoolPath: found.path }
  exiftoolVer = found.version
  // The output files of the utilities of the last run go (tz.md, § 6.10).
  void clearOutput()
  exiftool = new ExifTool(settings.exiftoolPath)
  // As many thumbnails at once as there are exiftool processes (previews of RAW come from them), at least 3.
  thumbnails = new ThumbnailService(exiftool, () => Math.max(3, exiftool.size), systemThumbnail)
  placeSearch = new PlaceSearch(settings.search.url, userAgent(), settings.language)
  geocoder = new Geocoder(settings.geocode.url, userAgent(), settings.language, settings.geocode.minIntervalMs)
  elevation = new ElevationService(settings.elevation.url, userAgent())
  return true
}

/**
 * exiftool (tz.md, § 2.2): the path of the settings; if it does not run, the usual places of
 * Windows. Not found — a message with "Download exiftool", "Open Settings File" and "Close";
 * null then, and the program exits.
 */
async function findExiftool(configured: string): Promise<{ path: string; version: string } | null> {
  try {
    const version = await exiftoolVersion(configured)
    log.info(`exiftool ${version}: ${configured}`)
    return { path: configured, version }
  } catch (e) {
    log.warn(`exiftool does not run (${configured}): ${String(e)}`)
  }
  for (const path of exiftoolCandidates(process.env, dirname(process.execPath))) {
    if (kindOf(path) !== 'file') continue
    try {
      const version = await exiftoolVersion(path)
      log.info(`exiftool ${version} found: ${path} (the path of the settings, "${configured}", does not run)`)
      return { path, version }
    } catch (e) {
      log.warn(`exiftool found but does not run: ${path}: ${String(e)}`)
    }
  }
  log.error(`exiftool not found (${configured}, nor in the usual places)`)
  // The choice comes again after a failed install or a wrong file, until something works or Close.
  for (;;) {
    const choice = dialog.showMessageBoxSync({
      type: 'error',
      title: t('error.exiftool.title'),
      message: t('error.exiftool.message', { path: configured }),
      detail: t('error.exiftool.detail'),
      buttons: [t('error.exiftool.install'), t('error.exiftool.download'), t('error.exiftool.choose'), t('dialog.close')],
      defaultId: 0,
      cancelId: 3,
      noLink: true
    })
    if (choice === 0) {
      const done = await installForGeoPhotos()
      if (done) return done
      continue
    }
    if (choice === 1) {
      await shell.openExternal(EXIFTOOL_DOWNLOAD_URL).catch((e: unknown) => log.error(`Cannot open ${EXIFTOOL_DOWNLOAD_URL}: ${String(e)}`))
      return null
    }
    if (choice === 2) {
      const done = await chooseExiftool()
      if (done) return done
      continue
    }
    return null
  }
}

/** Remembers the path of exiftool in the settings file (tz.md, § 2.2); a failure is logged only. */
function saveExiftoolPath(path: string): void {
  try {
    setUserSetting(paths.user, paths.schema, paths.defaults, ['exiftoolPath'], path)
    log.info(`exiftool path saved in ${paths.user}: ${path}`)
  } catch (e) {
    log.error(`Cannot save the exiftool path in ${paths.user}: ${String(e)}`)
  }
}

/** "Choose exiftool.exe…": the file is run before it is taken; a wrong one is told. */
async function chooseExiftool(): Promise<{ path: string; version: string } | null> {
  const files = dialog.showOpenDialogSync({
    title: t('error.exiftool.choose'),
    properties: ['openFile'],
    filters: [{ name: 'exiftool.exe', extensions: ['exe'] }]
  })
  const path = files?.[0]
  if (!path) return null
  try {
    const version = await exiftoolVersion(path)
    log.info(`exiftool ${version} chosen: ${path}`)
    saveExiftoolPath(path)
    return { path, version }
  } catch (e) {
    log.warn(`The chosen file is not a working exiftool: ${path}: ${String(e)}`)
    dialog.showMessageBoxSync({ type: 'error', title: t('error.exiftool.title'), message: t('error.exiftool.notExiftool', { path }), detail: String(e), buttons: [t('dialog.ok')] })
    return null
  }
}

/** True while exiftool is being installed: its progress window may be the only one. */
let installingExiftool = false

/**
 * "Install for GeoPhotos" (§ 2.2): next to GeoPhotos.exe, or in the user's profile when the
 * folder of the program is read-only (the path then goes to the settings). The progress is shown
 * in the window of the batch mode, with Cancel.
 */
async function installForGeoPhotos(): Promise<{ path: string; version: string } | null> {
  const programDir = dirname(process.execPath)
  // The installed program: its folder is wiped by updating and uninstalling (tz.md, § 2.5).
  const inProgram = !isInstalled() && (await canWriteIn(programDir))
  const dir = inProgram ? programDir : join(process.env['LOCALAPPDATA'] ?? app.getPath('userData'), 'GeoPhotos', 'exiftool')
  const abort = new AbortController()
  installingExiftool = true
  const w = createBatchWindow()
  try {
    await new Promise<void>((r) => w.webContents.once('did-finish-load', () => r()))
    const onCancel = (): void => abort.abort()
    ipcMain.on(IPC.batchCancel, onCancel)
    w.on('close', () => abort.abort())
    const report = (done: number, total: number): void => {
      if (w.isDestroyed()) return
      const mb = (n: number): number => Math.round(n / 1048576)
      w.webContents.send(IPC.batchState, { phase: 'exiftool', done, total, phaseDone: mb(done), phaseTotal: mb(total), seconds: null } satisfies BatchState)
      w.setProgressBar(total ? done / total : 2)
    }
    report(0, 0)
    try {
      const res = await installExiftool(dir, { fetch, userAgent: userAgent(), onProgress: report, signal: abort.signal, log })
      if (!inProgram) saveExiftoolPath(res.path)
      return res
    } finally {
      ipcMain.off(IPC.batchCancel, onCancel)
    }
  } catch (e) {
    const cancelled = abort.signal.aborted
    log.error(`exiftool not installed${cancelled ? ' (cancelled)' : ''}: ${String(e)}`)
    if (!w.isDestroyed()) w.destroy()
    if (!cancelled) {
      dialog.showMessageBoxSync({ type: 'error', title: t('error.exiftool.title'), message: t('error.exiftool.installFailed'), detail: String(e), buttons: [t('dialog.ok')] })
    }
    return null
  } finally {
    if (!w.isDestroyed()) w.destroy()
    installingExiftool = false
  }
}

/** The program names itself to OpenStreetMap services (tile and Nominatim usage policies). */
function userAgent(): string {
  return `GeoPhotos/${app.getVersion()} (Electron; manual photo geotagging)`
}

function initData(): Omit<InitData, 'opening'> {
  const { sources, skipped } = mapSources(settings)
  if (skipped.length) log.warn(t('error.tileSources', { keys: skipped.join(', ') }))
  // The tile source of the last run, if it is still in the settings (tz.md, § 7.1).
  const lastSource = mapState && sources.some((s) => s.key === mapState?.source) ? mapState.source : null
  return {
    strings,
    map: {
      sources,
      defaultSource: lastSource ?? settings.map.defaultSource,
      initialView: settings.map.initialView,
      markers: settings.map.markers,
      hoverThumbSize: settings.map.hoverThumbSize,
      thumbSize: settings.map.thumbnails.size,
      saved: mapState ? { lat: mapState.lat, lon: mapState.lon, zoom: mapState.zoom } : null,
      thumbnails: mapState?.thumbnails ?? false
    },
    tracks: settings.tracks,
    thumbScheme: THUMB_SCHEME,
    // Regional format of Windows (as in Explorer), for dates (tz.md, § 4.13).
    dateLocale: app.getSystemLocale() || strings['locale'] || 'en-US',
    update: updateState,
    stripPosition,
    gridThumb,
    stripThumb,
    videoSound,
    recent: recentFolders,
    places,
    favorites,
    eggs: eggs ? { list: eggs.forMap(settings.language), found: foundEggs.filter((f) => eggs?.has(f.id)) } : { list: [], found: [] }
  }
}

/**
 * Updates the recent folders: the menu follows at once; the state file is saved when possible
 * (if it cannot be written now, the list is kept in memory and saved on the next change).
 */
function setRecent(update: (list: string[]) => string[]): void {
  recentFolders = update(recentFolders)
  // A folder that left the list takes its project with it.
  projects = projects.filter((p) => !!p.folder && recentFolders.some((f) => samePath(f, p.folder!)))
  updateMenu(recentFolders)
  win?.webContents.send(IPC.recent, recentFolders)
  updateJumpList()
  saveAppState()
}

function saveAppState(): void {
  try {
    writeState(paths.state, { recentFolders, lastSession, projects, window: windowState, map: mapState, addFolder, stripPosition, gridThumb, stripThumb, videoSound, places, favorites, eggs: foundEggs, settingsAdded, settingsDefaults })
  } catch (e) {
    log.warn(`Cannot save state ${paths.state}: ${String(e)}`)
  }
}

/**
 * The open project as it is kept (tz.md, §§ 3.1, 7.1), with its current photo (`photo`; by
 * default the one on screen) and the strip scroll; null — nothing open.
 */
function sessionOf(photo?: string | null): Session | null {
  const project = current?.project
  if (!project || isEmptyProject(project)) return null
  const shown = ui.current === null ? undefined : current?.data.photos[ui.current]
  return {
    folder: project.folder,
    photo: photo === undefined ? (shown?.path ?? null) : photo,
    scroll: viewState?.scroll ?? 0,
    subfolders: project.subfolders,
    picked: project.picked,
    added: project.added,
    removed: project.removed,
    addFrom: project.addFrom,
    clocks: project.clocks
  }
}

/** The open project becomes the project of its folder in Open Recent (§ 3.1): it comes back from there as left. */
function storeProject(photo?: string | null): void {
  const s = sessionOf(photo)
  const folder = s?.folder
  if (!s || !folder || !recentFolders.some((f) => samePath(f, folder))) return
  projects = [s, ...projects.filter((p) => !p.folder || !samePath(p.folder, folder))]
}

/**
 * At exit, for the next start (tz.md, § 7.1): the open folder, its current photo and the strip
 * scroll; the map place, tile source and mode. The window place is taken when it closes.
 */
function rememberSession(): void {
  lastSession = sessionOf()
  storeProject()
  const thumbnails = ui.mapMode === 'thumbs'
  if (viewState) {
    const { lat, lon, zoom, source } = viewState
    mapState = { lat, lon, zoom, source, thumbnails }
  } else if (mapState) {
    mapState = { ...mapState, thumbnails }
  }
  saveAppState()
}

/**
 * The demo photos (tz.md, § 2.8): the zip carries them next to the program (`Demo`), the installer
 * puts them into Pictures (`GeoPhotos Demo`) when its box is ticked. Null — there are none.
 */
function demoFolder(): string | null {
  const candidates = [join(dirname(app.getPath('exe')), 'Demo'), join(app.getPath('pictures'), 'GeoPhotos Demo')]
  return candidates.find(isDirectory) ?? null
}

/** The very first run (no session, no recent folders yet): the demo folder opens, if there is one. */
async function openDemoOnFirstRun(): Promise<void> {
  const demo = demoFolder()
  if (!demo) return
  log.info(`First run: opening the demo photos ${demo}`)
  await loadProject({ ...EMPTY_PROJECT, folder: demo })
}

/**
 * Start without a parameter: the project and photo of the previous run (tz.md, §§ 7.1–7.2).
 */
async function restoreSession(): Promise<void> {
  if (!lastSession) return
  log.info(`Restoring the last session: ${lastSession.folder ?? '(no folder)'}`)
  await restoreProject(lastSession, true)
}

/**
 * A kept project comes back as it was left (tz.md, §§ 7.1, 3.1): at start (`atStart`: the map and
 * the strip scroll stay as at exit) or from Open Recent (the map shows its photos). A missing
 * folder: it goes without it (the added files stay); missing files drop out; a missing photo:
 * the first photo is selected. All only go to the log. False if nothing of it is left.
 */
async function restoreProject(s: Session, atStart: boolean): Promise<boolean> {
  const { photo } = s
  let folder = s.folder
  if (folder && !isDirectory(folder)) {
    log.info(`Folder of the project not found, going on without it: ${folder}`)
    folder = null
  }
  const there = (p: string, what: string): boolean => {
    const ok = kindOf(p) === 'file'
    if (!ok) log.info(`${what} of the project not found: ${p}`)
    return ok
  }
  const added = s.added.filter((p) => there(p, 'Added file'))
  const picked = folder && s.picked ? s.picked.filter((p) => there(p, 'File')) : null
  const project: Project = { folder, subfolders: s.subfolders, picked, added, removed: folder && !picked ? s.removed : [], addFrom: s.addFrom, clocks: s.clocks }
  if (isEmptyProject(project)) return false
  const photoOk = !!photo && kindOf(photo) === 'file'
  if (photo && !photoOk) log.info(`Selected photo of the project not found: ${photo}`)
  return loadProject(project, {
    selectPath: photoOk && photo ? photo : undefined,
    ...(atStart ? { restored: { scroll: s.scroll } } : {})
  })
}

/**
 * Folders and files dropped from Explorer or given at start (tz.md, § 3.1): the folders open as a
 * new project named by the first one, then the files are added to the strip.
 * `select` — the photo to select, alone (`--current`).
 */
async function openPaths(list: readonly string[], select: string | null = null): Promise<void> {
  const dirs = list.filter(isDirectory)
  const files = list.filter((p) => kindOf(p) === 'file')
  if (dirs[0] && !(await openFolder(dirs[0], select ?? undefined, dirs.slice(1)))) return
  if (files.length) await addFiles(files, select)
}

/** A link to a Wikipedia article: its coordinates from Wikipedia (tz.md, § 4.12.1); null offline or without them. */
async function articleCoords(text: string): Promise<LatLon | null> {
  const url = wikipediaRequest(text)
  if (!url) return null
  try {
    const res = await net.fetch(url, { headers: { 'User-Agent': userAgent() }, signal: AbortSignal.timeout(10_000) })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const c = wikipediaCoords(await res.json())
    log.info(`A Wikipedia article link → ${c ? formatCoords(c) : 'no coordinates'}`)
    return c
  } catch (e) {
    log.warn(`Coordinates of a Wikipedia article: ${String(e)}`)
    return null
  }
}

/** Files copied in Explorer: Electron gives them as `text/uri-list` (one file:// URL per line). */
async function clipboardFiles(): Promise<string[]> {
  try {
    for (const item of await clipboard.read()) {
      if (!item.types.includes('text/uri-list')) continue
      const v = await item.getType('text/uri-list')
      const list = typeof v === 'string' ? v : v instanceof Blob ? await v.text() : ''
      return list
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l.toLowerCase().startsWith('file:'))
        .map((l) => fileURLToPath(l))
    }
  } catch (e) {
    log.warn(`Files in the clipboard: ${String(e)}`)
  }
  return []
}

/** Open Recent (§ 3.1): the folder, or a message that it is gone. */
/**
 * Open Recent (tz.md, § 3.1): the project of the folder comes back as it was left; a folder
 * without one (kept before 0.45.0) opens whole.
 */
async function openRecent(folder: string): Promise<void> {
  if (!isDirectory(folder)) return folderMissing(folder)
  // The open project first: it may be this very one, changed since it was opened.
  storeProject()
  const saved = projects.find((p) => !!p.folder && samePath(p.folder, folder))
  if (!saved) {
    await openFolder(folder)
    return
  }
  if (!win || saving) return
  if (!(await confirmDiscard())) return
  log.info(`Open Recent: the project of ${folder}`)
  // Nothing of it is left: the folder as it is now.
  if (!(await restoreProject(saved, false))) await loadProject({ ...EMPTY_PROJECT, folder })
}

async function folderMissing(folder: string): Promise<void> {
  log.warn(`Folder not found: ${folder}`)
  setRecent((list) => removeRecent(list, folder))
  if (win) {
    await dialog.showMessageBox(win, {
      type: 'warning',
      title: t('error.folder.title'),
      message: t('error.folderMissing', { folder }),
      buttons: [t('dialog.ok')]
    })
  }
}

/**
 * Whether to load photos from the subfolders too (tz.md, § 3.2): by the setting `folders.subfolders`
 * (yes / no in the settings file), or by asking when a folder has any — once for all given (§ 3.1).
 */
async function askSubfolders(folders: readonly string[]): Promise<boolean> {
  const mode = settings.folders.subfolders
  if (mode !== 'ask') return mode === 'yes'
  const deep = await Promise.all(folders.map((f) => hasSubfolders(f).catch(() => false)))
  if (!win || !deep.includes(true)) return false
  const res = await dialog.showMessageBox(win, {
    type: 'question',
    title: t('subfolders.title'),
    message: t(folders.length > 1 ? 'subfolders.questionMany' : 'subfolders.question'),
    detail: folders.join('\n'),
    buttons: [t('dialog.yes'), t('dialog.no')],
    defaultId: 0,
    cancelId: 1,
    noLink: true
  })
  return res.response === 0
}

/**
 * Opens a folder (tz.md, § 3.1): a new project — the strip is the whole folder; unsaved changes
 * and the subfolders are asked about first (§§ 6.5, 3.2). `selectPath`: the photo to select.
 * `more` — other folders given with it: their files join the project as added ones (§ 3.1).
 * False if it did not open (cancelled, cannot be read).
 */
async function openFolder(folder: string, selectPath?: string, more: readonly string[] = []): Promise<boolean> {
  if (!win || saving) return false
  if (!(await confirmDiscard())) return false
  const subfolders = await askSubfolders([folder, ...more])
  return loadProject({ ...EMPTY_PROJECT, folder, subfolders }, { selectPath, skipRejected: true, more })
}

/**
 * The photos of a project: the chosen files of its folder (or the whole folder without the files
 * taken off), and the added files. `skipRejected` — the whole folder is being opened: without the
 * photos rejected in Lightroom (tz.md, § 3.2.1); those chosen by themselves are always taken. `folders` —
 * whole folders opened with it (§ 3.1): their files are given back in `more`, to join the added ones.
 */
async function scanProject(
  project: Project,
  skipRejected = false,
  folders: readonly string[] = []
): Promise<{ entries: Entry[]; unreadable: string[]; rejected: number; more: string[] }> {
  const unreadable: string[] = []
  const more: string[] = []
  let rejected = 0
  const entries: Entry[] = []
  if (project.folder && project.picked) {
    const scanned = await scanFiles(project.folder, project.picked, exiftool)
    unreadable.push(...scanned.unreadable)
    entries.push(...entriesOfScan(scanned))
  } else if (project.folder) {
    const scanned = await scanFolder(project.folder, exiftool, { subfolders: project.subfolders, skipRejected })
    unreadable.push(...scanned.unreadable)
    rejected = scanned.rejected ?? 0
    entries.push(...entriesOfScan(scanned).filter((e) => !project.removed.some((r) => samePath(r, e.photo.path))))
  }
  if (project.added.length) {
    const scanned = await scanFiles(project.folder, project.added, exiftool)
    unreadable.push(...scanned.unreadable)
    const have = filesOf(entries)
    entries.push(...entriesOfScan(scanned).filter((e) => !have.has(e.photo.path.toLowerCase())))
  }
  for (const dir of folders) {
    let scanned: ScannedFolder
    try {
      scanned = await scanFolder(dir, exiftool, { subfolders: project.subfolders, skipRejected })
    } catch (e) {
      // The others still open; this one is in the log.
      unreadable.push(`${dir} (${String(e)})`)
      continue
    }
    unreadable.push(...scanned.unreadable)
    rejected += scanned.rejected ?? 0
    // One of the folders may be inside another.
    const have = filesOf(entries)
    const fresh = entriesOfScan(scanned).filter((e) => !have.has(e.photo.path.toLowerCase()))
    more.push(...fresh.map((e) => e.photo.path))
    entries.push(...fresh.map((e) => ({ ...e, photo: { ...e.photo, name: displayName(project.folder, e.photo.path) } })))
  }
  // The corrections of the cameras' clocks (tz.md, § 3.9.8): the times on the strip with them.
  return { entries: renumber(withClocks(joinPairs(entries), project.clocks)), unreadable, rejected, more }
}

/**
 * Reads a project and shows it: opening a folder, Refresh (`keep`), the last session at start
 * (`restored`, tz.md, § 7.1: the strip scroll comes back, the map stays).
 */
async function loadProject(
  opened: Project,
  opts: { selectPath?: string; skipRejected?: boolean; more?: readonly string[]; restored?: { scroll: number }; keep?: { paths: string[]; filter: StripFilter } } = {}
): Promise<boolean> {
  const { selectPath, restored, keep } = opts
  if (!win) return false
  // The project on the strip now is kept for its folder in Open Recent (§ 3.1).
  storeProject()
  let project = opened
  const folder = titleFolder(project)
  win.webContents.send(IPC.folderLoading, { folder })
  const started = Date.now()
  let scanned
  try {
    scanned = await scanProject(project, opts.skipRejected, opts.more)
  } catch (e) {
    log.error(`Cannot open folder ${folder}: ${String(e)}`)
    await dialog.showMessageBox(win, {
      type: 'error',
      title: t('error.folder.title'),
      message: t('error.folder.message', { folder }),
      detail: String(e),
      buttons: [t('dialog.ok')]
    })
    // Back to what was shown before; nothing — the start screen (§ 4.18).
    if (current) win.webContents.send(IPC.folderLoaded, current.data)
    else win.webContents.send(IPC.idle)
    return false
  }

  if (scanned.more.length) project = { ...project, added: [...project.added, ...scanned.more] }
  // A whole folder becomes the list of its files: files that appear in it later do not join (§ 3.1).
  if (project.folder && !project.picked) {
    const extra = new Set(project.added.map((p) => p.toLowerCase()))
    project = { ...project, picked: scanned.entries.flatMap(pathsOf).filter((p) => !extra.has(p.toLowerCase())), removed: [] }
  }
  generation++
  thumbnails.clear()
  liveVideos.clear()
  const photos = scanned.entries.map((e) => e.photo)
  const chosen = selectPath ? scanned.entries.find((e) => hasFile(e, selectPath))?.photo : undefined
  current = projectOf(scanned.entries, project, chosen?.id ?? null)
  for (const dir of scanned.unreadable) log.warn(`Folder skipped, cannot be read: ${dir}`)
  // A new project: nothing is asked for yet, and every point may be asked again (tz.md, § 5.5).
  wanted.address.clear()
  wanted.altitude.clear()
  addressRetry.clear()
  altitudeRetry.clear()
  selection = new Set(chosen ? [chosen.id] : [])
  clearHistory()
  win.webContents.send(IPC.folderLoaded, {
    ...current.data,
    ...(restored ? { restored: { scroll: restored.scroll } } : {}),
    ...(keep ? { keep: { ids: idsByPath(current.data.photos, keep.paths), filter: keep.filter } } : {})
  })
  // Only folders go to Open Recent (§ 3.1).
  const name = project.folder
  if (name) setRecent((list) => addRecent(list, name))
  storeProject(chosen?.path ?? null)
  refreshEditState()
  kickQueues()

  const withCoords = photos.filter((p) => p.coords).length
  const parts = [
    name ? `folder ${name}${project.subfolders ? ' (with subfolders)' : ''}${opened.picked ? `, files chosen: ${opened.picked.length}` : ''}` : 'no folder',
    ...(opts.more?.length ? [`with folders ${opts.more.join(', ')}`] : []),
    ...(project.added.length ? [`added files: ${project.added.length}`] : []),
    ...(project.removed.length ? [`taken off the strip: ${project.removed.length}`] : []),
    ...(scanned.rejected ? [`rejected in Lightroom, not loaded: ${scanned.rejected}`] : [])
  ]
  fitWorkers()
  log.info(
    `Opened: ${parts.join('; ')}; photos: ${photos.length}, with coordinates: ${withCoords}; ` +
      `read in ${((Date.now() - started) / 1000).toFixed(2)} s, exiftool processes: ${exiftool.size}`
  )
  reportReadErrors(photos)
  return true
}

/** Files that could not be read: in the log and in a window (tz.md, § 6.7). */
function reportReadErrors(photos: readonly Photo[]): void {
  const failed = photos.filter((p) => p.error)
  for (const p of failed) log.warn(`Read error: ${p.path}: ${p.error}`)
  if (failed.length && win) {
    void dialog.showMessageBox(win, {
      type: 'warning',
      title: t('error.read.title'),
      message: t('error.read.message', { count: failed.length, total: photos.length }),
      detail: failed
        .slice(0, 30)
        .map((p) => `${p.name}: ${p.error}`)
        .join('\n'),
      buttons: [t('dialog.ok')]
    })
  }
}

/** Adding files that is under way: the next add waits for it, so both land on the strip. */
let addingFiles: Promise<void> = Promise.resolve()

/**
 * Adds files to the strip (tz.md, § 3.1: Add Files…, dropped files, files given at start)
 * without starting a new project: what is on the strip stays, with its unsaved changes. Files
 * already on it are not added again. The added photos become selected, the first of them current;
 * the map shows those with coordinates. `select` — only this photo becomes selected, if it is on
 * the strip (`--current`).
 */
function addFiles(list: readonly string[], select: string | null = null): Promise<void> {
  addingFiles = addingFiles.then(() => addFilesNow(list, select)).catch((e) => log.error(`Adding files failed: ${String(e)}`))
  return addingFiles
}

async function addFilesNow(list: readonly string[], select: string | null): Promise<void> {
  if (!win) return
  const present = filesOf(entriesOf(current))
  const unique = [...new Map(list.filter((p) => isSupported(p) || isTrackFile(p)).map((p) => [p.toLowerCase(), p] as const)).values()]
  const fresh = unique.filter((p) => !present.has(p.toLowerCase()))
  if (!fresh.length) {
    log.info(`Nothing to add: ${list.length} file(s), on the strip already or not photos or videos`)
    const there = select ? entriesOf(current).find((e) => hasFile(e, select))?.photo : undefined
    if (current && there) {
      selection = new Set([there.id])
      win.webContents.send(IPC.folderLoaded, { ...keptView(current), selected: there.id, keep: { ids: [there.id], filter: ui.filter } })
      refreshEditState()
    }
    return
  }
  const base = current?.project ?? EMPTY_PROJECT
  win.webContents.send(IPC.folderLoading, { folder: titleFolder(base), adding: true })
  let scanned: ScannedFolder
  try {
    scanned = await scanFiles(base.folder, fresh, exiftool)
  } catch (e) {
    log.error(`Cannot add files: ${String(e)}`)
    if (current) win.webContents.send(IPC.folderLoaded, keptView(current))
    await dialog.showMessageBox(win, {
      type: 'error',
      title: t('error.add.title'),
      message: t('error.add.message', { count: fresh.length }),
      detail: String(e),
      buttons: [t('dialog.ok')]
    })
    return
  }
  // Saving changes the photos it writes: they are merged after it.
  while (saving) await sleep(200)
  if (!win) return

  // The strip as it is now: it may have changed meanwhile.
  const kept = entriesOf(current)
  const project = current?.project ?? EMPTY_PROJECT
  const have = filesOf(kept)
  const added = withClocks(
    entriesOfScan(scanned)
      .filter((e) => !have.has(e.photo.path.toLowerCase()))
      .map((e) => ({ ...e, photo: { ...e.photo, name: displayName(project.folder, e.photo.path) } })),
    project.clocks
  )
  for (const dir of scanned.unreadable) log.warn(`Folder skipped, cannot be read: ${dir}`)
  if (!added.length) {
    log.info('Nothing added')
    if (current) win.webContents.send(IPC.folderLoaded, keptView(current))
    return
  }
  // A MOV on the strip by itself that is the pair of an added photo goes with the photo (§ 3.3.7).
  const paired = new Set(added.flatMap((e) => (e.source.live?.kind === 'pair' ? [e.source.live.video.path.toLowerCase()] : [])))
  const stays = kept.filter((e) => !paired.has(e.source.path.toLowerCase()))
  const addedPaths = new Set(added.map((e) => e.photo.path.toLowerCase()))
  // The other file of a RAW+JPEG pair joins the one on the strip (§ 3.4), with its unsaved changes.
  const entries = renumber(withClocks(joinPairs([...stays, ...added]), project.clocks))
  const isAdded = (e: Entry): boolean => pathsOf(e).some((p) => addedPaths.has(p.toLowerCase()))
  const ids = entries.filter(isAdded).map((e) => e.photo.id)
  // In the order they were given: the title names the folder of the first one (§ 4.13).
  const given = fresh.map((p) => p.toLowerCase())
  const rank = (p: string): number => given.indexOf(p.toLowerCase())
  const next = {
    ...withAdded(
      { ...project, added: project.added.filter((p) => !paired.has(p.toLowerCase())) },
      added.map((e) => e.photo.path).sort((a, b) => rank(a) - rank(b))
    ),
    // The next Add Photos… of this project opens where these came from (§ 3.1).
    addFrom: parentOf(fresh[0]!)
  }
  generation++
  // The added photos become selected; a track is selected alone (tz.md, § 3.9.4): only tracks
  // added — the first of them. The map shows all that was added.
  const photoIds = ids.filter((id) => !entries[id]!.photo.track)
  const only = select ? entries.find((e) => hasFile(e, select))?.photo.id : undefined
  const chosen = only !== undefined ? [only] : photoIds.length ? photoIds : ids.slice(0, 1)
  current = projectOf(entries, next, chosen[0] ?? null)
  selection = new Set(chosen)
  // What was changed before can still be undone (§ 6.6); a MOV that joined its photo is no photo now.
  history.forget([...paired])
  // A JPEG that joined its RAW goes by the path of the RAW now.
  for (const e of entries.filter(isAdded)) {
    const jpeg = e.source.pair?.source.path
    if (!jpeg || addedPaths.has(jpeg.toLowerCase())) continue
    history.rename(jpeg, e.photo.path)
    for (const paths of [wanted.address, wanted.altitude]) if (paths.delete(jpeg)) paths.add(e.photo.path)
  }
  win.webContents.send(IPC.folderLoaded, { ...current.data, keep: { ids: chosen, filter: ui.filter }, show: ids })
  refreshEditState()
  kickQueues()
  fitWorkers()
  log.info(`Files added: ${added.length}; photos on the strip: ${entries.length}: ${added.map((e) => e.photo.path).join(', ')}`)
  reportReadErrors(added.map((e) => e.photo))
}

/** The strip as it is, sent again (after the "adding…" status): selection, filter, map, scroll stay. */
function keptView(folder: OpenFolder): FolderData {
  return {
    ...folder.data,
    selected: ui.current,
    restored: { scroll: viewState?.scroll ?? 0 },
    keep: { ids: ui.ids, filter: ui.filter }
  }
}

/**
 * Del (tz.md, § 6.6): the selected photos or track leave the strip, the files on disk stay. If
 * some have unsaved changes, the user is asked first; those changes are then lost. Files of the
 * folder taken off are remembered (Refresh and the next run do not bring them back). The next item
 * of the strip becomes current.
 */
async function removePhotos(req: unknown): Promise<void> {
  if (!win || !current || saving || asking || !validRemovePhotos(req) || req.generation !== current.data.generation) return
  const asked = current
  const askedIds = new Set(req.ids.filter((id) => id < asked.data.photos.length))
  if (!askedIds.size) return
  const changed = [...askedIds].filter((id) => asked.data.photos[id]!.modified).length
  if (changed) {
    asking = true
    try {
      const { response } = await dialog.showMessageBox(win, {
        type: 'question',
        title: t('remove.title'),
        message: t('remove.message', { count: changed }),
        buttons: [t('remove.remove'), t('unsaved.cancel')],
        defaultId: 0,
        cancelId: 1,
        noLink: true
      })
      if (response !== 0) return
    } finally {
      asking = false
    }
  }
  // The strip may have changed while the question was open.
  if (current !== asked || saving) return
  takeOff(askedIds, false)
}

/** Takes photos or tracks off the strip: Del, or Redo of it (`redone`). */
function takeOff(ids: ReadonlySet<number>, redone: boolean): void {
  const folder = current
  if (!win || !folder) return
  const gone = folder.data.photos.filter((p) => ids.has(p.id))
  history.recordRemoval(
    gone.length,
    {
      gone: entriesOf(folder).filter((e) => ids.has(e.photo.id)),
      order: folder.data.photos.map((p) => p.path),
      project: folder.project,
      current: ui.current === null ? null : (folder.data.photos[ui.current]?.path ?? null)
    },
    redone
  )
  const nextOld = afterRemoval(folder.data.photos.map((p) => p.id), ids)
  const nextPath = nextOld === null ? null : folder.data.photos[nextOld]!.path
  const entries = renumber(entriesOf(folder).filter((e) => !ids.has(e.photo.id)))
  const project = withRemoved(folder.project, entriesOf(folder).filter((e) => ids.has(e.photo.id)).flatMap(pathsOf))
  const nextId = nextPath === null ? null : (entries.find((e) => e.photo.path === nextPath)?.photo.id ?? null)
  generation++
  current = isEmptyProject(project) ? null : projectOf(entries, project, nextId)
  selection = new Set(nextId === null ? [] : [nextId])
  const lost = gone.filter((p) => p.modified).length
  log.info(
    `Taken off the strip: ${gone.length}${lost ? ` (unsaved changes of ${lost} lost)` : ''}: ${gone.map((p) => p.path).join(', ')}`
  )
  const data: FolderData = current
    ? { ...current.data, restored: { scroll: viewState?.scroll ?? 0 }, keep: { ids: [...selection], filter: ui.filter } }
    : { folder: '', photos: [], generation, selected: null }
  win.webContents.send(IPC.folderLoaded, data)
  refreshEditState()
  kickQueues()
  fitWorkers()
}

/**
 * Ctrl+Z after Del (tz.md, § 6.6): the items come back to their places in the strip, selected.
 * Those added again meanwhile are there already.
 */
function restoreRemoval(r: Removal): void {
  if (!win) return
  const now = entriesOf(current)
  const have = filesOf(now)
  // One file of a RAW+JPEG pair may have been added again: the other comes back to it (§ 3.4).
  const gone = r.gone
    .flatMap((e) => (pathsOf(e).some((p) => have.has(p.toLowerCase())) ? splitPair(e) : [e]))
    .filter((e) => !have.has(e.photo.path.toLowerCase()))
  const project = withReturned(current?.project ?? null, r.project, gone.flatMap(pathsOf))
  const rank = new Map(r.order.map((p, i) => [p.toLowerCase(), i]))
  const pos = (e: Entry, i: number): number => rank.get(e.photo.path.toLowerCase()) ?? r.order.length + i
  const all = withClocks(joinPairs([...now, ...gone]), project.clocks)
    .map((e) => ({ ...e, photo: { ...e.photo, name: itemName(project.folder, e) } }))
    .map((e, i) => ({ e, at: pos(e, i) }))
  const entries = renumber(all.sort((a, b) => a.at - b.at).map((x) => x.e))
  const back = new Set(r.gone.map((e) => e.photo.path.toLowerCase()))
  const returned = entries.filter((e) => back.has(e.photo.path.toLowerCase()))
  const ids = returned.map((e) => e.photo.id)
  const cur = returned.find((e) => e.photo.path === r.current)?.photo.id ?? ids[0] ?? null
  generation++
  current = projectOf(entries, project, cur)
  selection = new Set(ids)
  log.info(`Undo: back in the strip: ${gone.length}: ${gone.map((e) => e.photo.path).join(', ')}`)
  win.webContents.send(IPC.folderLoaded, { ...current.data, restored: { scroll: viewState?.scroll ?? 0 }, keep: { ids, filter: ui.filter } })
  win.webContents.send(IPC.command, { type: 'showPhotos', ids, note: t('undo.done', { what: t('undo.removal', { count: ids.length }) }) })
  refreshEditState()
  kickQueues()
  fitWorkers()
}

/** Ctrl+Y after it: the same items leave the strip again. */
function redoRemoval(r: Removal): void {
  const back = new Set(r.gone.map((e) => e.photo.path.toLowerCase()))
  const ids = new Set((current?.data.photos ?? []).filter((p) => back.has(p.path.toLowerCase())).map((p) => p.id))
  if (!ids.size) return refreshEditState()
  takeOff(ids, true)
  win?.webContents.send(IPC.command, { type: 'showPhotos', ids: [...selection], note: t('undo.redone', { what: t('undo.removal', { count: ids.size }) }) })
}

/** The file dialog of Open Folder… and Add Files… (§ 3.1): filtered to photos and videos. */
async function chooseFiles(title: string, many: boolean, prefer: string | null = null): Promise<string[]> {
  if (!win) return []
  // `prefer` if it is still there; else the open folder, or the last one opened, also in an earlier run.
  const startDir = [prefer, current?.data.folder, recentFolders[0]].find((d): d is string => !!d && isDirectory(d))
  const res = await dialog.showOpenDialog(win, {
    title,
    properties: many ? ['openFile', 'multiSelections'] : ['openFile'],
    filters: [
      // Tracks too (tz.md, § 3.9.2).
      { name: t('dialog.photos'), extensions: [...SUPPORTED_EXTENSIONS, ...TRACK_EXTENSIONS] },
      { name: t('dialog.allFiles'), extensions: ['*'] }
    ],
    ...(startDir ? { defaultPath: startDir } : {})
  })
  return res.canceled ? [] : res.filePaths
}

/**
 * Open Photos… (tz.md, § 3.1, since 0.45.0): a new project of the chosen files only (all of the
 * folder — Ctrl+A, the title of the dialog says so); named by the folder of the first one.
 */
async function chooseFolder(): Promise<void> {
  const files = await chooseFiles(t('dialog.openFolder'), true)
  if (!files.length || !win || saving) return
  if (!(await confirmDiscard())) return
  await loadProject({ ...EMPTY_PROJECT, folder: parentOf(files[0]!), picked: files })
}

/** Add Files… (§ 3.1): the chosen files join the strip. */
async function chooseAddFiles(): Promise<void> {
  // The dialog opens where files were added from the last time (§ 3.1), not in the open folder.
  // Where photos were last added to this project from; in a project just begun — its folder (§ 3.1).
  const project = current?.project
  const from = project ? (project.addFrom ?? project.folder) : addFolder
  const files = await chooseFiles(t('dialog.addFiles'), true, from)
  if (!files.length) return
  if (!project) {
    addFolder = parentOf(files[0]!)
    saveAppState()
  }
  await addFiles(files)
}

/** The filter named in View → Filter: … of the menu now shown. */
let menuFilter: StripFilter = 'all'
/** Help or About is open in the window: the menu bar is unavailable (tz.md, § 4.9). */
let menuLocked = false
/** Get or Delete in the Edit items of the address and the altitude of the menu now shown (§ 4.9). */
let menuData: MenuData = { address: 'get', altitude: 'get' }

/** The selected photos and tracks, in the order of their ids. */
function pickedItems(): Photo[] {
  const photos = current?.data.photos ?? []
  return [...selection].map((id) => photos[id]).filter((p): p is Photo => !!p)
}

/** Edit → Get / Delete Address (or Altitude), as the context menu's item (tz.md, §§ 4.9, 5.5, 5.6). */
function menuDataState(kind: 'address' | 'altitude'): ReturnType<typeof dataItem> {
  return dataItem(kind, pickedItems().filter((p) => !p.track), saving)
}

function editData(kind: 'address' | 'altitude'): void {
  const state = menuDataState(kind)
  if (!state.enabled) return
  if (state.item.startsWith('delete')) deleteData(kind, pickedItems())
  else getFor(kind, pickedItems())
}

/** A utility of Tools → Utilities runs (tz.md, § 6.10): another one, Save and edits wait. */
let runningUtility = false

/** The name of a utility in the menu and the status bar. */
function utilityName(ref: UtilityRef): string {
  return 'builtin' in ref ? t(`utility.${ref.builtin}`).replace(/&/g, '') : (settings.utilities[ref.user]?.name ?? '')
}

function utilitySpec(ref: UtilityRef): UtilitySpec | null {
  if ('builtin' in ref) return BUILTIN_SPEC[ref.builtin]
  const u = settings.utilities[ref.user]
  return u ? { readOnly: !!u.readOnly, showOutput: !!u.showOutput } : null
}

/**
 * Whether the item of the utility is available: photos are selected (tracks do not count), nothing
 * is being saved; the built-in ones that change files — not with `save.xmpOnly`, which promises
 * that no photo file is changed (author's decision 2026-12-02).
 */
function utilityEnabled(ref: UtilityRef): boolean {
  const spec = utilitySpec(ref)
  if (!spec || saving || runningUtility || asking) return false
  // The clock corrections: whenever the project has photos with one (§ 6.10), with xmpOnly too.
  if ('builtin' in ref && ref.builtin === 'writeClockCorrections') return clockWriteEntries().length > 0
  if ('builtin' in ref && !spec.readOnly && settings.save.xmpOnly) return false
  // Not when it would skip every selected photo: an iPhone live photo for Remove Motion Photo Video, say.
  const folder = current
  return !!folder && pickedItems().some((p) => !p.track && filesOfItem(p, folder.sources[p.id]!).some((f) => !skipReason(ref, utilityTarget(f.source))))
}

/** What the skip rules of the utilities need to know of a file (tz.md, § 6.10). */
function utilityTarget(source: PhotoSource): UtilityTarget {
  const f = formatOf(source.path)
  return { raw: !!f?.raw, video: !!f?.video, live: source.live?.kind ?? null }
}

/** Tools → Utilities → …: the selected photos, one exiftool command each (tz.md, § 6.10). */
async function runUtility(ref: UtilityRef): Promise<void> {
  if (!win || !current || !utilityEnabled(ref)) return
  if ('builtin' in ref && ref.builtin === 'writeClockCorrections') return writeClocks(utilityName(ref))
  const spec = utilitySpec(ref)!
  const name = utilityName(ref)
  const user = 'user' in ref ? settings.utilities[ref.user]! : null
  if (user) {
    const bad = forbiddenArg(user.args)
    if (bad !== null) {
      log.error(`Utility "${name}": the argument ${bad} is not allowed`)
      sendSaveState({ phase: 'utilityDone', text: t('utility.forbidden', { name, arg: bad }) })
      return
    }
  }
  const paths = pickedItems()
    .filter((p) => !p.track)
    .map((p) => p.path)

  // A utility that writes goes past Save: unsaved changes of these photos are saved first.
  if (!spec.readOnly) {
    const dirty = pickedItems().filter((p) => !p.track && p.modified)
    if (dirty.length) {
      if (!(await askBox({ title: name, message: t('utility.unsaved', { count: dirty.length }), yes: t('utility.saveAndRun') }))) return
      const failed = await save(new Set(dirty.map((p) => p.id)))
      if (failed === null || failed.length || !current) return
    }
  }

  // What it runs on, and what it leaves (by the paths: saving may have read the photos again).
  const byPath = new Map(entriesOf(current).map((e) => [e.photo.path.toLowerCase(), e]))
  const targets = paths.flatMap((p) => {
    const e = byPath.get(p.toLowerCase())
    if (!e) return []
    // Both files of a RAW+JPEG pair, each by its own rules (§ 3.4).
    return filesOfItem(e.photo, e.source).map(({ source }) => ({ path: source.path, skip: skipReason(ref, utilityTarget(source)), pair: source.live?.kind === 'pair' }))
  })
  const run = targets.filter((x) => !x.skip)
  const skipped = targets.filter((x) => x.skip)
  const reasons = [...new Set(skipped.map((x) => t(`utility.skip.${x.skip}`)))].join(', ')
  if (!run.length) {
    sendSaveState({ phase: 'utilityDone', text: t('utility.nothing', { name, reasons }) })
    return
  }
  if (!spec.readOnly) {
    // Remove All breaks an iPhone pair (tz.md, § 6.10): the question says so.
    const pairs = 'builtin' in ref && ref.builtin === 'removeAllExceptLocation' ? run.filter((x) => x.pair).length : 0
    const detail = [
      t('utility.confirmDetail'),
      ...(pairs ? [t('utility.livePairs', { count: pairs })] : []),
      ...(skipped.length ? [t('utility.willSkip', { count: skipped.length, reasons })] : [])
    ].join('\n\n')
    if (!(await askBox({ title: name, message: t('utility.confirm', { count: run.length }), detail, yes: t('utility.run'), warning: true }))) return
  }
  if (!current || !utilityEnabled(ref)) return

  // As while saving: edits, opening and closing wait (§ 6.8); the window shows the overlay.
  runningUtility = true
  saving = true
  refreshEditState()
  const started = Date.now()
  log.info(`Utility "${name}" on ${run.length} file(s)${skipped.length ? `, ${skipped.length} skipped` : ''}${user ? `: exiftool ${user.args.join(' ')}` : ''}`)
  const results: FileResult[] = []
  try {
    exiftool.ensureWorkers(workersFor(run.length))
    let done = 0
    sendSaveState({ phase: 'utility', text: t('utility.progress', { name, done, total: run.length }) })
    const builtin = 'builtin' in ref ? ref.builtin : null
    const args = user ? user.args : builtin === 'showAllMetadata' ? SHOW_ALL_ARGS : REMOVE_ALL_ARGS
    const one = async (path: string): Promise<FileResult> => {
      const r = builtin === 'removeMotionVideo' ? await removeMotionVideo(exiftool, path) : await runOnFile(exiftool, args, path, spec.readOnly)
      done++
      sendSaveState({ phase: 'utility', text: t('utility.progress', { name, done, total: run.length }) })
      return r
    }
    // A few at a time: the exiftool processes share them.
    const queue = run.map((x) => x.path)
    const workers = Array.from({ length: Math.min(exiftool.size, queue.length) }, async () => {
      for (let p = queue.shift(); p !== undefined; p = queue.shift()) results.push(await one(p))
    })
    await Promise.all(workers)
    // The output always goes to the log (tz.md, §§ 6.9, 6.10).
    for (const r of results) {
      const head = `Utility "${name}": ${r.path}: ${r.outcome}${r.message ? ` — ${r.message}` : ''}`
      if (r.outcome === 'error') log.error(head)
      else log.info(head)
      if (r.output && !spec.showOutput) log.verbose(r.output)
    }
    for (const x of skipped) log.info(`Utility "${name}": ${x.path}: skipped — ${x.skip}`)
    if (spec.showOutput) {
      const order = new Map(run.map((x, i) => [x.path, i]))
      results.sort((a, b) => order.get(a.path)! - order.get(b.path)!)
      const file = await writeOutput(name, results)
      log.info(`Utility "${name}": output in ${file}`)
      const err = await shell.openPath(file)
      if (err) log.error(`Cannot open ${file}: ${err}`)
    }
    log.info(`Utility "${name}" done in ${((Date.now() - started) / 1000).toFixed(2)} s`)
  } catch (e) {
    log.error(`Utility "${name}" failed: ${String(e)}`)
  } finally {
    runningUtility = false
    saving = false
  }
  // The changed files are read again: thumbnails, coordinates, live photos (§ 6.10).
  const changed = results.filter((r) => r.outcome === 'changed').map((r) => r.path)
  if (!spec.readOnly && changed.length) await rereadFiles(changed)
  const n = countOutcomes([...results.map((r) => r.outcome), ...skipped.map(() => 'skipped' as const)])
  const errors = run.length - results.length + n.error
  const parts = [
    ...(n.read ? [t('utility.read', { count: n.read })] : []),
    ...(n.changed ? [t('utility.changed', { count: n.changed })] : []),
    ...(n.unchanged ? [t('utility.unchanged', { count: n.unchanged })] : []),
    ...(n.skipped ? [t('utility.skipped', { count: n.skipped })] : []),
    ...(errors ? [t('utility.errors', { count: errors })] : [])
  ]
  sendSaveState({ phase: 'utilityDone', text: t(errors ? 'utility.resultLog' : 'utility.result', { name, list: parts.join(', ') }) })
  refreshEditState()
}

/** The photos of the project with a correction of their camera's clock (tz.md, §§ 3.9.8, 6.10). */
function clockWriteEntries(): Entry[] {
  const folder = current
  if (!folder) return []
  return entriesOf(folder).filter((e) => takesClock(e.photo) && !!folder.project.clocks[cameraKey(e.photo)])
}

/**
 * Tools → Utilities → Write Camera Clock Corrections (tz.md, § 6.10): the corrections of all
 * cameras of the project go into the files, as the corrected times — not only the selected photos.
 * A question lists them by camera; the files change at once, past Save, without Undo. Then the corrections leave the project: the times are
 * in the files now, the strip stays as it was. A photo that could not be written (a video written
 * only to a sidecar, an error) goes back to the time in its file.
 */
async function writeClocks(name: string): Promise<void> {
  if (!win || !current) return
  const clocks = current.project.clocks
  const keys = [...new Set(clockWriteEntries().map((e) => cameraKey(e.photo)))]
  // Unsaved changes of these photos are saved first, as for every utility that writes.
  const dirty = clockWriteEntries().filter((e) => e.photo.modified)
  if (dirty.length) {
    if (!(await askBox({ title: name, message: t('clockWrite.unsaved', { count: dirty.length }), yes: t('utility.saveAndRun') }))) return
    const failed = await save(new Set(dirty.map((e) => e.photo.id)))
    if (failed === null || failed.length || !current) return
  }
  const xmpOnly = settings.save.xmpOnly
  const plans = clockWriteEntries().map((e) => ({
    e,
    plan: clockPlanOf(e, clocks[cameraKey(e.photo)]!, xmpOnly)
  }))
  const run = plans.flatMap((x) => ('steps' in x.plan ? [{ e: x.e, steps: x.plan.steps }] : []))
  const skipped = plans.length - run.length
  // By camera: "+1:03 — Canon EOS 5D Mark II, photos: 48".
  const lines = keys
    .sort((a, b) => a.localeCompare(b))
    .map((k) => t('clockWrite.line', { diff: clockText(clocks[k]!), camera: k || t('clockWrite.noModel'), count: plans.filter((x) => cameraKey(x.e.photo) === k).length }))
  const detail = [lines.join('\n'), t('utility.confirmDetail'), ...(skipped ? [t('clockWrite.skipVideo', { count: skipped })] : [])].join('\n\n')
  if (!(await askBox({ title: name, message: t('clockWrite.confirm'), detail, yes: t('clockWrite.write'), warning: true }))) return
  if (!current || saving || runningUtility) return

  runningUtility = true
  saving = true
  refreshEditState()
  const started = Date.now()
  log.info(`Utility "${name}": ${run.length} photo(s), ${keys.map((k) => `${k || '(no model)'} ${clocks[k]} s`).join(', ')}${skipped ? `, ${skipped} skipped` : ''}`)
  const changed: string[] = []
  let errors = 0
  try {
    let done = 0
    sendSaveState({ phase: 'utility', text: t('utility.progress', { name, done, total: run.length }) })
    for (const { e, steps } of run) {
      try {
        for (const step of steps) await runStep(exiftool, step, undefined, log)
        changed.push(...pathsOf(e))
        log.info(`Utility "${name}": ${e.source.path}: ${e.photo.date} — to ${steps.map((s) => (s.create ? `${s.path} (created)` : s.path)).join(', ')}`)
      } catch (err) {
        errors++
        log.error(`Utility "${name}": ${e.source.path}: ${String(err)}`)
      }
      done++
      sendSaveState({ phase: 'utility', text: t('utility.progress', { name, done, total: run.length }) })
    }
    for (const x of plans) if ('skip' in x.plan) log.info(`Utility "${name}": ${x.e.source.path}: skipped — a video written only to a sidecar`)
    log.info(`Utility "${name}" done in ${((Date.now() - started) / 1000).toFixed(2)} s`)
  } finally {
    runningUtility = false
    saving = false
  }
  // The corrections leave the project: the written photos are read again with the new times in
  // their files, the others go back to theirs.
  if (current) {
    const rest: Clocks = { ...current.project.clocks }
    for (const k of keys) delete rest[k]
    retime(rest)
    if (changed.length) await rereadFiles(changed)
    else storeProject()
  }
  const parts = [
    ...(changed.length ? [t('utility.changed', { count: changed.length })] : []),
    ...(skipped ? [t('utility.skipped', { count: skipped })] : []),
    ...(errors ? [t('utility.errors', { count: errors })] : [])
  ]
  sendSaveState({ phase: 'utilityDone', text: t(errors ? 'utility.resultLog' : 'utility.result', { name, list: parts.join(', ') }) })
  refreshEditState()
}

/** The corrected time of a photo into its files (§ 6.10): both of a RAW+JPEG pair get the same (§ 3.4). */
function clockPlanOf(e: Entry, seconds: number, xmpOnly: boolean): ClockPlan {
  const plans = filesOfItem(e.photo, e.source).map(({ source }) =>
    clockWritePlan(source, e.photo.date!, seconds, { xmpOnly, live: source.live?.kind === 'pair' ? source.live.video : null })
  )
  const steps = plans.flatMap((p) => ('steps' in p ? p.steps : []))
  return steps.length ? { steps } : { skip: 'video' }
}

/** A question with "yes" and Cancel; true — yes. */
async function askBox(o: { title: string; message: string; detail?: string; yes: string; warning?: boolean }): Promise<boolean> {
  if (!win || asking) return false
  asking = true
  try {
    const { response } = await dialog.showMessageBox(win, {
      type: o.warning ? 'warning' : 'question',
      title: o.title,
      message: o.message,
      ...(o.detail ? { detail: o.detail } : {}),
      buttons: [o.yes, t('unsaved.cancel')],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    })
    return response === 0
  } finally {
    asking = false
  }
}

/**
 * Files changed outside of Save (Tools → Utilities, tz.md, § 6.10) are read again: their photos
 * on the strip get what the files hold now; the rest of the strip, the selection, the filter,
 * the map stay. Undo starts again, as after Save.
 */
async function rereadFiles(paths: readonly string[]): Promise<void> {
  if (!win || !current) return
  const base = current.project
  let scanned: ScannedFolder
  try {
    scanned = await scanFiles(base.folder, paths, exiftool)
  } catch (e) {
    log.error(`Cannot read the changed files again: ${String(e)}`)
    return
  }
  if (!current) return
  const fresh = new Map(entriesOfScan(scanned).map((e) => [e.photo.path.toLowerCase(), { ...e, photo: { ...e.photo, name: displayName(current!.project.folder, e.photo.path) } }]))
  // File by file: a utility may have changed only one of a RAW+JPEG pair (§ 3.4); joined again below.
  let before = entriesOf(current).flatMap(splitPair)
  // An iPhone pair the utility broke (Remove All, § 6.10): its MOV, hidden with the photo till now,
  // joins the strip as a video of its own.
  const broken = before.flatMap((e) =>
    e.source.live?.kind === 'pair' && fresh.has(e.photo.path.toLowerCase()) && fresh.get(e.photo.path.toLowerCase())!.source.live?.kind !== 'pair' ? [e.source.live.video.path] : []
  )
  let project = current.project
  if (broken.length) {
    try {
      const movs = await scanFiles(base.folder, broken, exiftool)
      if (!current) return
      before = [...entriesOf(current).flatMap(splitPair), ...entriesOfScan(movs).map((e) => ({ ...e, photo: { ...e.photo, name: displayName(current!.project.folder, e.photo.path) } }))]
      project = withAdded(current.project, broken)
      log.info(`Live pairs broken by a utility, their videos on the strip: ${broken.join(', ')}`)
    } catch (e) {
      log.error(`Cannot read the videos of broken pairs: ${String(e)}`)
    }
  }
  const pickedPaths = new Set(pickedItems().map((p) => p.path.toLowerCase()))
  const curPath = ui.current === null ? null : (current.data.photos[ui.current]?.path ?? null)
  const entries = renumber(withClocks(joinPairs(before.map((e) => fresh.get(e.photo.path.toLowerCase()) ?? e)), project.clocks))
  for (const p of paths) {
    thumbnails.forget(p)
    liveVideos.delete(p)
  }
  generation++
  const cur = curPath ? (entries.find((e) => samePath(e.photo.path, curPath))?.photo.id ?? null) : null
  current = projectOf(entries, project, cur)
  selection = new Set(entries.filter((e) => pickedPaths.has(e.photo.path.toLowerCase())).map((e) => e.photo.id))
  clearHistory()
  win.webContents.send(IPC.folderLoaded, { ...current.data, restored: { scroll: viewState?.scroll ?? 0 }, keep: { ids: [...selection], filter: ui.filter } })
  storeProject()
  log.info(`Read again after a utility: ${paths.length} file(s)`)
  reportReadErrors(entries.filter((e) => pathsOf(e).some((p) => fresh.has(p.toLowerCase()))).map((e) => e.photo))
}

function updateMenu(recent: string[]): void {
  Menu.setApplicationMenu(
    buildMenu(
      t,
      {
        openFolder: () => void chooseFolder(),
        addFiles: () => void chooseAddFiles(),
        openRecent: (folder) => void openRecent(folder),
        clearRecent: () => setRecent(() => []),
        save: () => void save(),
        saveSelected: () => void save(selection),
        openSettings: () => void openSettingsFile(),
        openLogs: () => void openLogFolder(),
        exit: () => app.quit(),
        copyCoords: () => win?.webContents.send(IPC.command, { type: 'copyCoords' }),
        pasteCoords: () => win?.webContents.send(IPC.command, { type: 'pasteCoords' }),
        clearCoords: () => win?.webContents.send(IPC.command, { type: 'clearCoords' }),
        editData: (kind) => editData(kind),
        setDirection: () => win?.webContents.send(IPC.command, { type: 'setDirection' }),
        removeFromStrip: () => win?.webContents.send(IPC.command, { type: 'removeFromStrip' }),
        selectAll: () => win?.webContents.send(IPC.command, { type: 'selectAll' }),
        toggleView: () => win?.webContents.send(IPC.command, { type: 'toggleView' }),
        showOnMap: () => win?.webContents.send(IPC.command, { type: 'showOnMap' }),
        setLanguage: (code) => void setLanguage(code),
        runUtility: (ref) => void runUtility(ref),
        toggleThumbnails: () => win?.webContents.send(IPC.command, { type: 'toggleThumbnails' }),
        toggleGrid: () => win?.webContents.send(IPC.command, { type: 'toggleGrid' }),
        undo: () => undoRedo('undo'),
        redo: () => undoRedo('redo'),
        findPlace: () => win?.webContents.send(IPC.command, { type: 'findPlace' }),
        setStripPosition: (position) => setStripPosition(position),
        nextFilter: () => win?.webContents.send(IPC.command, { type: 'nextFilter' }),
        shortcuts: () => win?.webContents.send(IPC.command, { type: 'toggleHelp' }),
        about: () => win?.webContents.send(IPC.command, { type: 'showAbout' })
      },
      recent,
      dev,
      { list: languages, current: settings.language },
      ui.filter,
      menuLocked,
      menuData,
      settings.utilities.map((u) => u.name)
    )
  )
  menuFilter = ui.filter
  refreshEditState()
}

/** "Undo: coordinates of 12 photos" (tz.md, § 6.6). */
function undoWhat(kind: UndoKind, count: number): string {
  return t(`undo.${kind}`, { count })
}

/** The history starts again: another project, or a utility has rewritten files (tz.md, § 6.6). */
function clearHistory(): void {
  history.clear()
  refreshEditState()
}

/**
 * Ctrl+Z / Ctrl+Y (tz.md, § 6.6): the photos of the step get back their coordinates with the
 * address and altitude; they become selected in the window, and the status bar says what was done.
 */
function undoRedo(dir: 'undo' | 'redo'): void {
  if (saving) return
  const photos = current?.data.photos ?? []
  const step = dir === 'undo' ? history.undo(photos, favorites, current?.project.clocks) : history.redo(photos, favorites, current?.project.clocks)
  if (!step) return
  if (step.removal) return dir === 'undo' ? restoreRemoval(step.removal.data) : redoRemoval(step.removal.data)
  // The favourite places (§ 5.3): the list as it was; the window shows it.
  if (step.favorites) {
    favorites = step.favorites
    saveAppState()
    log.verbose(`${dir === 'undo' ? 'Undo' : 'Redo'}: favourite places (${favorites.length})`)
    const note = t(dir === 'undo' ? 'undo.done' : 'undo.redone', { what: t('undo.favorites') })
    win?.webContents.send(IPC.command, { type: 'setFavorites', favorites, note })
    refreshEditState()
    return
  }
  if (!current) return
  const byPath = new Map(photos.map((p) => [p.path.toLowerCase(), p]))
  const restored = step.states.flatMap((s) => {
    const p = byPath.get(s.path.toLowerCase())
    if (!p) return []
    // The direction comes back too, or goes if the photo had none then (§ 4.21).
    const { direction: _now, target: _at, ...base } = p
    const { path: _path, ...state } = s
    // Saved since: what the file holds now differs, so the photo is modified again (§ 6.6).
    return [{ ...base, ...state, modified: isModified(state, current!.fileMeta[p.id]) }]
  })
  const what = undoWhat(step.kind, restored.length)
  log.verbose(`${dir === 'undo' ? 'Undo' : 'Redo'}: ${step.kind}, ${restored.length} photo(s): ${restored.map((p) => p.name).join(', ')}`)
  // The address and altitude came back with the point: none are to be got for it any more. Else an
  // altitude of 0 would be checked (§ 5.6) and replaced, and the photo would never be as in its file.
  for (const p of restored) {
    if (p.address) wanted.address.delete(p.path)
    if (p.altitude !== null) wanted.altitude.delete(p.path)
  }
  applyPhotos(restored)
  let ids = restored.map((p) => p.id)
  // A correction of a camera's clock comes back (or goes) with it (tz.md, § 3.9.8).
  if (step.clocks) {
    const moved = retime(step.clocks)
    ids = ids.flatMap((id) => moved.get(id) ?? [])
  }
  win?.webContents.send(IPC.command, { type: 'showPhotos', ids, note: t(dir === 'undo' ? 'undo.done' : 'undo.redone', { what }) })
  refreshEditState()
}

/**
 * The corrections of the cameras' clocks change (tz.md, § 3.9.8): the times of their photos move,
 * the strip takes its new order (the selection follows its photos), the window
 * shows it as it was otherwise. Returns old id → new id.
 */
function retime(clocks: Clocks): Map<number, number> {
  const folder = current
  if (!folder) return new Map()
  const before = entriesOf(folder)
  const entries = renumber(withClocks(before, clocks))
  const idOf = new Map(entries.map((e) => [e.photo.path.toLowerCase(), e.photo.id]))
  const moved = new Map(before.map((e) => [e.photo.id, idOf.get(e.photo.path.toLowerCase())!]))
  const cur = ui.current === null ? null : (moved.get(ui.current) ?? null)
  generation++
  current = projectOf(entries, { ...folder.project, clocks }, cur)
  selection = new Set([...selection].flatMap((id) => moved.get(id) ?? []))
  log.info(`Clocks of the cameras: ${Object.entries(clocks).map(([k, s]) => `${k || '(no model)'} ${s} s`).join(', ') || 'none'}`)
  win?.webContents.send(IPC.folderLoaded, { ...current.data, restored: { scroll: viewState?.scroll ?? 0 }, keep: { ids: [...selection], filter: ui.filter } })
  refreshEditState()
  return moved
}

/**
 * A photo dropped with Shift onto a track line (tz.md, § 3.9.8) or onto a photo of another camera
 * (§ 3.9.9 «Поправка часов по снимку»): the question whether its camera's clock is that far from the
 * track or from that camera; yes — the correction for all its photos, and the coordinates of the
 * drop (the point on the line; by § 4.5 for a photo), one Undo step. False — no (the window places
 * the photos itself).
 */
async function setClock(req: unknown): Promise<boolean> {
  if (!win || !current || saving || asking || !validSetClock(req) || req.generation !== current.data.generation) return false
  const asked = current
  const p = asked.data.photos[req.id]
  if (!p || !takesClock(p)) return false
  const key = cameraKey(p)
  const other = req.target === undefined ? null : asked.data.photos[req.target]
  if (req.target !== undefined && (!other || !takesClock(other) || cameraKey(other) === key)) return false
  const dropIds = req.drop?.ids ?? []
  if (dropIds.some((id) => !asked.data.photos[id] || asked.data.photos[id]!.track)) return false
  const count = asked.data.photos.filter((q) => takesClock(q) && cameraKey(q) === key).length
  const had = asked.project.clocks[key] ?? 0
  if (req.seconds === had) return false
  const name = (k: string): string => (k ? t('clock.camera', { name: k }) : t('clock.noModel'))
  const message = other
    ? t(req.seconds >= 0 ? 'clock.behindPhoto' : 'clock.aheadPhoto', { camera: name(key), other: name(cameraKey(other)), diff: clockDiff(req.seconds) })
    : t(req.seconds >= 0 ? 'clock.behind' : 'clock.ahead', { camera: name(key), diff: clockDiff(req.seconds) })
  asking = true
  let yes = false
  try {
    const { response } = await dialog.showMessageBox(win, {
      type: 'question',
      title: t('clock.title'),
      message,
      detail: t('clock.apply', { count }),
      buttons: [t('dialog.yes'), t('dialog.no')],
      defaultId: 0,
      cancelId: 1,
      noLink: true
    })
    yes = response === 0
  } finally {
    asking = false
  }
  if (!yes || current !== asked || saving) return false
  const clocks: Clocks = { ...asked.project.clocks }
  if (req.seconds) clocks[key] = req.seconds
  else delete clocks[key]
  // The photos the coordinates go to: the one dropped onto the line, or those of the drop (§ 4.5).
  const placed = req.coords ? { ids: [req.id], coords: req.coords } : (req.drop ?? null)
  history.recordClock(placed ? placed.ids.map((id) => asked.data.photos[id]!) : [], asked.project.clocks)
  const moved = retime(clocks)
  if (placed) {
    const ids = placed.ids.flatMap((id) => moved.get(id) ?? [])
    if (ids.length) applyPhotos(assignCoords(current.data.photos, current.fileMeta, ids, placed.coords))
  }
  log.info(`Clock of ${key || '(no model)'}: ${req.seconds} s for ${count} photo(s), set by ${p.path}${other ? ` against ${other.path}` : ''}`)
  return true
}

/** "1 h 03 min", "12 min 30 s", "40 s": how far a clock is (§ 3.9.8). */
function clockDiff(seconds: number): string {
  const s = Math.abs(seconds)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h) return t('clock.hm', { h, m: String(m).padStart(2, '0') })
  if (m) return t('clock.ms', { m, s: sec })
  return t('clock.s', { s: sec })
}

/** View → Strip Position (tz.md, § 4.1): the window rearranges at once; kept for the next run. */
function setStripPosition(position: StripPosition): void {
  stripPosition = position
  saveAppState()
  win?.webContents.send(IPC.command, { type: 'setStripPosition', position })
  refreshEditState()
}

function isDirty(): boolean {
  return !!current?.data.photos.some((p) => p.modified)
}

/** Title with `*` (tz.md, § 4.13) and the Save items follow the unsaved changes and the selection. */
function refreshEditState(): void {
  const photos = current?.data.photos ?? []
  win?.setTitle(windowTitle(current?.data.folder, isDirty()))
  const menu = Menu.getApplicationMenu()
  const saveItem = menu?.getMenuItemById(MENU_ID.save)
  const selItem = menu?.getMenuItemById(MENU_ID.saveSelected)
  if (saveItem) saveItem.enabled = !saving && photosToSave(photos).length > 0
  if (selItem) selItem.enabled = !saving && photosToSave(photos, selection).length > 0

  // Edit (tz.md, § 4.9): Copy — the current photo has coordinates; Paste, Clear, Remove — there is
  // a selection (photos for Paste and Clear: a track has no coordinates of its own); Select All —
  // there are photos.
  const picked = [...selection].map((id) => photos[id]).filter((p): p is Photo => !!p)
  const pickedPhotos = picked.filter((p) => !p.track)
  const enable = (id: string, on: boolean): void => {
    const item = menu?.getMenuItemById(id)
    if (item) item.enabled = on
  }
  const currentPhoto = ui.current === null ? undefined : photos[ui.current]
  enable(MENU_ID.copyCoords, !!currentPhoto?.coords && !currentPhoto.track)
  // Undo / Redo wait while saving (§ 6.6).
  const next = history.next()
  enable(MENU_ID.undo, !saving && !!next.undo)
  enable(MENU_ID.redo, !saving && !!next.redo)
  enable(MENU_ID.pasteCoords, !saving && pickedPhotos.length > 0)
  enable(MENU_ID.clearCoords, !saving && pickedPhotos.some((p) => p.coords))
  enable(MENU_ID.removeFromStrip, !saving && picked.length > 0)
  enable(MENU_ID.selectAll, photos.some((p) => !p.track))
  // Address, altitude and direction — as in the photo's context menu (§§ 4.9, 4.19, 0.51.0).
  const address = menuDataState('address')
  const altitude = menuDataState('altitude')
  enable(MENU_ID.address, address.enabled)
  enable(MENU_ID.altitude, altitude.enabled)
  enable(MENU_ID.setDirection, !saving && picked.length === 1 && !!currentPhoto?.coords && !currentPhoto.track)
  // Tools → Utilities (§ 6.10).
  for (const id of BUILTIN_UTILITIES) enable(utilityItemId({ builtin: id }), utilityEnabled({ builtin: id }))
  settings.utilities.forEach((_, i) => enable(utilityItemId({ user: i }), utilityEnabled({ user: i })))

  // The View menu follows the window: mode, active filter; an empty filter is not available.
  const viewItem = menu?.getMenuItemById(MENU_ID.photoView)
  if (viewItem) {
    viewItem.enabled = photos.length > 0
    viewItem.checked = ui.view === 'photo'
  }
  // Show on Map: one photo — it needs coordinates, a track is shown whole (tz.md, § 3.9.4); several —
  // some of them has a point or is a track (§ 4.4.2, 0.51.0).
  const showItem = menu?.getMenuItemById(MENU_ID.showOnMap)
  if (showItem) showItem.enabled = canShowOnMap(currentPhoto, picked)
  const thumbsItem = menu?.getMenuItemById(MENU_ID.thumbnails)
  if (thumbsItem) thumbsItem.checked = ui.mapMode === 'thumbs'
  const gridItem = menu?.getMenuItemById(MENU_ID.grid)
  if (gridItem) {
    gridItem.enabled = photos.length > 0
    gridItem.checked = ui.grid
  }
  const stripItem = menu?.getMenuItemById(MENU_ID.strip[stripPosition])
  if (stripItem) stripItem.checked = true
  // Filter: … is available while some filter besides "all" has photos (tz.md, § 4.9).
  const counts = photoCounts(photos)
  enable(MENU_ID.filter, counts.withCoords + counts.withoutCoords + counts.modified > 0)

  // Get turned into Delete or back: the menu is built anew (it calls this again, then nothing differs).
  const data: MenuData = { address: address.item.startsWith('delete') ? 'delete' : 'get', altitude: altitude.item.startsWith('delete') ? 'delete' : 'get' }
  if (menu && (data.address !== menuData.address || data.altitude !== menuData.altitude)) {
    menuData = data
    updateMenu(recentFolders)
  }
}

/** Applies changed photos in main and sends them to the window. */
function applyPhotos(changed: Photo[]): void {
  if (!current || !changed.length) return
  for (const p of changed) {
    // New coordinates of a photo that had an address or altitude: new ones are got by themselves
    // (tz.md, §§ 5.5, 5.6) — the old ones were removed with the old point.
    const old = current.data.photos[p.id]
    const again = old ? refetchAfterMove(old, p) : null
    if (again?.address) wanted.address.add(p.path)
    if (again?.altitude) wanted.altitude.add(p.path)
    current.data.photos[p.id] = p
  }
  const msg: PhotosChanged = { generation: current.data.generation, photos: changed }
  win?.webContents.send(IPC.photosChanged, msg)
  refreshEditState()
  // New coordinates may need an address and an altitude (tz.md, §§ 5.5, 5.6).
  kickQueues()
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/**
 * Points whose address did not come in this folder (§ 5.5): no answer — asked again later in the
 * background; no address there, or the last try failed — not asked again.
 */
const addressRetry = new RetryBook()
let addressRunning = false

/** Points of the open folder that need an address, except those in `blocked`. */
function addressPoints(blocked: ReadonlySet<string>): number {
  return pointsWithoutAddress(wantedPhotos('address'), blocked).size
}

/** Points to ask for their address now (§ 5.5). */
function addressLeft(): number {
  return addressPoints(addressRetry.blocked(Date.now()))
}

/** Points still to get an address: now, or later on a retry. */
function addressAll(): number {
  return addressPoints(addressRetry.finalKeys())
}

/** Points whose altitude did not come (§ 5.6), as for the addresses. */
const altitudeRetry = new RetryBook()
let altitudeRunning = false

function altitudePoints(blocked: ReadonlySet<string>): number {
  return pointsWithoutAltitude(wantedPhotos('altitude'), blocked).size
}

/** Points to ask for their altitude now. */
function altitudeLeft(): number {
  return altitudePoints(altitudeRetry.blocked(Date.now()))
}

/** Points still to get an altitude: now, or later on a retry. */
function altitudeAll(): number {
  return altitudePoints(altitudeRetry.finalKeys())
}

/**
 * Nothing to ask now, but some points wait for a retry: pause a little (at most a second, so
 * another folder stops the wait at once). False when nothing waits.
 */
async function waitForRetry(book: RetryBook, all: () => number): Promise<boolean> {
  if (!all()) return false
  reportQueue()
  const now = Date.now()
  await sleep(Math.min(1000, Math.max(50, (book.nextAt(now) ?? now + 1000) - now)))
  return true
}

/**
 * About how long the rest takes, seconds: an address request at most once per interval, the
 * altitudes a request per 100 points; the two go side by side.
 */
function pendingSeconds(addresses: number, altitudes: number): number {
  const a = (addresses * Math.max(geocoder.intervalMs, 500)) / 1000
  const h = Math.ceil(altitudes / ELEVATION_BATCH)
  return Math.ceil(Math.max(a, h))
}

/** The status bar: points still to get (waiting retries too), about how long the rest takes now. */
function reportQueue(): void {
  const now = Date.now()
  const asking = addressLeft() + altitudeLeft()
  // Only retries left: about the time until the nearest one.
  const next = Math.min(addressRetry.nextAt(now) ?? Infinity, altitudeRetry.nextAt(now) ?? Infinity)
  win?.webContents.send(IPC.queueState, {
    address: addressAll(),
    altitude: altitudeAll(),
    seconds: asking || next === Infinity ? pendingSeconds(addressLeft(), altitudeLeft()) : Math.ceil((next - now) / 1000)
  })
}

/** Starts getting addresses and altitudes if some photos wait for them. */
function kickQueues(): void {
  reportQueue()
  if (!addressRunning && addressAll() > 0) void runAddresses()
  if (!altitudeRunning && altitudeAll() > 0) void runAltitudes()
}

/**
 * Get Altitude (§ 5.6): up to 100 points per request, the altitude for every photo at a point
 * that waits for one. Waits while saving; stops when nothing is left or the folder closes.
 */
async function runAltitudes(): Promise<void> {
  altitudeRunning = true
  try {
    for (;;) {
      while (saving) await sleep(200)
      const folder = current
      if (!folder) break
      const batch = [...pointsWithoutAltitude(wantedPhotos('altitude'), altitudeRetry.blocked(Date.now()))].slice(0, ELEVATION_BATCH)
      if (!batch.length) {
        if (await waitForRetry(altitudeRetry, altitudeAll)) continue
        break
      }
      const res = await elevation.get(batch.map(([, c]) => c))
      if (current !== folder) continue
      if (!res.ok) {
        for (const [key] of batch) altitudeRetry.failed(key, Date.now())
        log.warn(`Altitudes for ${batch.length} point(s) not received (asked again later): ${res.error}`)
        reportQueue()
        continue
      }
      const changed: Photo[] = []
      batch.forEach(([key, point], i) => {
        const alt = res.values[i]
        if (alt === null || alt === undefined) {
          altitudeRetry.nothing(key)
          return
        }
        // A 0 that the terrain confirms stays and is not asked again in this folder (§ 5.6).
        const at = photosAt(wantedPhotos('altitude'), point).filter((id) => needsAltitude(folder.data.photos[id]!.altitude))
        const ids = at.filter((id) => checkedAltitude(folder.data.photos[id]!.altitude, alt) !== null)
        if (ids.length < at.length) altitudeRetry.nothing(key)
        else altitudeRetry.done(key)
        const zeros = ids.filter((id) => folder.data.photos[id]!.altitude === 0)
        if (zeros.length) log.info(`Altitude 0 at ${formatCoords(point)} is wrong (terrain ${Math.round(alt)} m): ${zeros.length} photo(s)`)
        changed.push(...assignAltitude(folder.data.photos, folder.fileMeta, ids, alt))
      })
      log.verbose(`Altitudes found (not saved): ${batch.length} point(s), ${changed.length} photo(s)`)
      if (changed.length) applyPhotos(changed)
      else reportQueue()
    }
  } finally {
    altitudeRunning = false
    reportQueue()
  }
}

/**
 * Tools → Language (tz.md, § 2.3): saved in the settings file, and the program restarts at once
 * (settings apply at start, § 8.5): it closes the usual way (unsaved changes are asked about) and
 * comes back with its folder as at any start.
 */
async function setLanguage(code: string): Promise<void> {
  // Compared with the last choice, not the running language: choosing back must be saved too.
  if (code === (languageChoice ?? settings.language)) return
  try {
    setUserSetting(paths.user, paths.schema, paths.defaults, ['language'], code)
    languageChoice = code
    log.info(`Language "${code}" saved in ${paths.user}`)
  } catch (e) {
    log.error(`Cannot save the language in ${paths.user}: ${String(e)}`)
    if (win) void dialog.showMessageBox(win, { type: 'error', message: String(e), buttons: [t('dialog.ok')] })
    updateMenu(recentFolders)
    return
  }
  restartOnQuit = true
  app.quit()
}

/**
 * Delete Address / Delete Altitude of the context menu (tz.md, §§ 5.5, 5.6, 0.49.0): the selected
 * photos lose it until Save (one Undo step); to get a fresh one, Get it again.
 */
function deleteData(kind: 'address' | 'altitude', photos: readonly Photo[]): void {
  if (!current || saving) return
  const folder = current
  const changed = photos
    .filter((p) => !p.track && p.coords && hasData(kind, p))
    .map((p) => {
      wanted[kind].delete(p.path)
      const next = kind === 'address' ? { ...p, address: null } : { ...p, altitude: null }
      return { ...next, modified: isModified(next, folder.fileMeta[p.id]) }
    })
  if (!changed.length) return
  history.record(kind === 'address' ? 'deleteAddress' : 'deleteAltitude', changed.map((p) => folder.data.photos[p.id]!))
  log.info(`${kind === 'address' ? 'Address' : 'Altitude'} deleted (not saved): ${changed.length} photo(s): ${changed.map((p) => p.name).join(', ')}`)
  applyPhotos(changed)
}

/**
 * Get Address / Get Altitude of the context menu (tz.md, §§ 5.5, 5.6, 0.49.0): the selected photos
 * with a point and without it are looked up; points given up on are asked again.
 */
function getFor(kind: 'address' | 'altitude', photos: readonly Photo[]): void {
  const need = photos.filter((p) => !p.track && p.coords && (kind === 'address' ? !p.address : needsAltitude(p.altitude)))
  if (!need.length) return
  for (const p of need) wanted[kind].add(p.path)
  if (kind === 'address') addressRetry.clear()
  else altitudeRetry.clear()
  log.info(`Get ${kind === 'address' ? 'Address' : 'Altitude'}: ${need.length} photo(s)`)
  kickQueues()
}

/**
 * Gets Get Address done (§ 5.5): one point at a time, the found address for every photo at that
 * point that waits for one. Waits while saving; stops when nothing is left or the folder closes.
 */
async function runAddresses(): Promise<void> {
  addressRunning = true
  try {
    for (;;) {
      while (saving) await sleep(200)
      const folder = current
      if (!folder) break
      const next = pointsWithoutAddress(wantedPhotos('address'), addressRetry.blocked(Date.now())).entries().next()
      if (next.done) {
        if (await waitForRetry(addressRetry, addressAll)) continue
        break
      }
      const [key, point] = next.value
      const res = await geocoder.reverse(point)
      if (current !== folder) continue
      if (!res.ok || !res.address) {
        if (res.ok) {
          addressRetry.nothing(key)
          log.info(`No address at ${formatCoords(point)}`)
        } else {
          addressRetry.failed(key, Date.now())
          const again = addressRetry.isFinal(key) ? 'given up' : 'asked again later'
          log.warn(`Address for ${formatCoords(point)} not received (${again}): ${res.error}`)
        }
        reportQueue()
        continue
      }
      addressRetry.done(key)
      const ids = photosAt(wantedPhotos('address'), point).filter((id) => !folder.data.photos[id]!.address)
      const changed = assignAddress(folder.data.photos, folder.fileMeta, ids, res.address)
      log.verbose(`Address found (not saved): ${formatCoords(point)} → ${addressText(res.address)}: ${changed.length} photo(s)`)
      if (changed.length) applyPhotos(changed)
      else reportQueue()
    }
  } finally {
    addressRunning = false
    reportQueue()
  }
}



/**
 * Photos of the open folder still waiting for an address or an altitude (§§ 5.5, 5.6), also
 * those whose point waits for a retry; points given up on are left out.
 */
function pendingPhotos(): Photo[] {
  if (!current) return []
  return current.data.photos.filter((p) => {
    if (!p.coords) return false
    const key = pointKey(p.coords)
    return (
      (wanted.address.has(p.path) && !p.address && !addressRetry.isFinal(key)) ||
      (wanted.altitude.has(p.path) && p.altitude === null && !altitudeRetry.isFinal(key))
    )
  })
}

/**
 * Closing the program (tz.md, §§ 6.5, 10). While addresses or altitudes are still being found:
 * stay, save and finish them in the background, or exit without them; then, as always, the
 * question about unsaved changes.
 */
async function confirmExit(): Promise<'stay' | 'exit' | 'background'> {
  const left = pendingPhotos().length
  if (left && win) {
    asking = true
    let response: number
    try {
      ;({ response } = await dialog.showMessageBox(win, {
        type: 'question',
        title: t('exitPending.title'),
        message: t('exitPending.message', { count: left, time: formatDuration(pendingSeconds(addressLeft(), altitudeLeft()), t) }),
        buttons: [t('exitPending.stay'), t('exitPending.background'), t('exitPending.exit')],
        defaultId: 1,
        cancelId: 0,
        noLink: true
      }))
    } finally {
      asking = false
    }
    if (response === 0) return 'stay'
    if (response === 1) {
      log.info(`Exit: ${left} photo(s) are finished in the background`)
      const failed = await save(undefined, { askPending: false })
      // Not saved (cancelled, or some files failed: their list is shown): the program stays.
      return failed !== null && failed.length === 0 ? 'background' : 'stay'
    }
    log.info(`Exit without ${left} address(es)/altitude(s)`)
  }
  return (await confirmDiscard()) ? 'exit' : 'stay'
}

/**
 * The main window closes; the rest of the addresses and altitudes are found and written in the
 * progress window of the batch mode, which closes by itself when done (tz.md, § 10).
 */
async function finishInBackground(w: BrowserWindow): Promise<void> {
  const pending = pendingPhotos()
  const paths = pending.flatMap((p) => filesOfItem(p, current!.sources[p.id]!).map((f) => f.source.path))
  const opts: BatchOptions = {
    address: pending.some((p) => wanted.address.has(p.path)),
    altitude: pending.some((p) => wanted.altitude.has(p.path)),
    subfolders: false,
    overwrite: false
  }
  // The session is remembered now; the background work does not change it.
  rememberSession()
  batchOnly = true
  current = null
  const done = runBatchWindow(paths, opts)
  w.destroy()
  app.exit(await done)
}

/** Esc while saving waits for addresses and altitudes (tz.md, § 5.5, 0.49.0). */
let waitCancelled = false

/**
 * Saving while addresses or altitudes are still being found (§§ 5.5, 5.6): wait for them, save
 * without them, or cancel (false).
 */
async function askPendingBeforeSave(): Promise<boolean> {
  const addresses = addressLeft()
  const altitudes = altitudeLeft()
  if ((!addresses && !altitudes) || !win) return true
  const list = [
    ...(addresses ? [t('pending.addresses', { count: addresses })] : []),
    ...(altitudes ? [t('pending.altitudes', { count: altitudes })] : [])
  ].join(', ')
  const { response } = await dialog.showMessageBox(win, {
    type: 'question',
    title: t('pending.title'),
    message: t('pending.message', { list, time: formatDuration(pendingSeconds(addresses, altitudes), t) }),
    buttons: [t('pending.wait'), t('pending.skip'), t('unsaved.cancel')],
    defaultId: 0,
    cancelId: 2,
    noLink: true
  })
  if (response === 2) return false
  if (response === 0) {
    log.info(`Saving waits for ${addresses} address(es), ${altitudes} altitude(s)`)
    waitCancelled = false
    for (let n = addressLeft() + altitudeLeft(); n > 0; n = addressLeft() + altitudeLeft()) {
      // Esc (§ 5.5, 0.49.0): no saving; the addresses and altitudes keep coming in the background.
      if (waitCancelled) {
        waitCancelled = false
        log.info(`Saving cancelled while waiting (${n} left)`)
        sendSaveState({ phase: 'cancelled' })
        return false
      }
      sendSaveState({ phase: 'waiting', left: n })
      await sleep(300)
    }
    sendSaveState({ phase: 'waiting', left: 0 })
  }
  return true
}

function sendSaveState(state: SaveState): void {
  win?.webContents.send(IPC.saveState, state)
}

/**
 * "Save" (all modified photos) or "Save Selected" (tz.md, § 6). Returns the photos that could
 * not be written (their list is shown in a window, § 6.8), or null if saving was cancelled.
 */
async function save(only?: ReadonlySet<number>, opts: { askPending?: boolean } = {}): Promise<SaveFailure[] | null> {
  if (!current || saving) return []
  if (opts.askPending !== false && !(await askPendingBeforeSave())) return null
  if (!current || saving) return []
  const folder = current
  const toSave = photosToSave(folder.data.photos, only)
  if (!toSave.length) return []
  saving = true
  refreshEditState()
  log.info(`Saving ${toSave.length} photo(s) in ${folder.data.folder}`)
  sendSaveState({ phase: 'progress', done: 0, total: toSave.length })
  let failed: SaveFailure[] = []
  try {
    const outcome = await savePhotos(
      exiftool,
      toSave.map((p) => ({ photo: p, source: folder.sources[p.id]!, old: folder.fileMeta[p.id]?.coords ?? null })),
      log,
      (done, total) => sendSaveState({ phase: 'progress', done, total }),
      { xmpOnly: settings.save.xmpOnly, agent: agentName(app.getVersion()) }
    )
    failed = outcome.failed
    for (const s of outcome.saved) {
      folder.sources[s.id] = s.source
      folder.fileMeta[s.id] = fileMetaOf(s.photo)
    }
    saving = false
    if (current === folder) applyPhotos(outcome.saved.map((s) => s.photo))
    sendSaveState({ phase: 'done', saved: outcome.saved.length, failed: failed.length })
    log.info(`Saved: ${outcome.saved.length}, failed: ${failed.length}`)
  } catch (e) {
    // exiftool itself failed (e.g. it was closed): nothing is marked as saved.
    log.error(`Saving failed: ${String(e)}`)
    failed = toSave.map((p) => ({ id: p.id, name: p.name, error: String(e) }))
    sendSaveState({ phase: 'done', saved: 0, failed: failed.length })
  } finally {
    saving = false
    refreshEditState()
  }
  if (failed.length && win) {
    await dialog.showMessageBox(win, {
      type: 'error',
      title: t('error.write.title'),
      message: t('error.write.message', { count: failed.length, total: toSave.length }),
      detail: failed
        .slice(0, 30)
        .map((f) => `${f.name}: ${f.error}`)
        .join('\n'),
      buttons: [t('dialog.ok')]
    })
  }
  return failed
}

/**
 * Unsaved changes before leaving the folder or the program (tz.md, § 6.5): save, don't save,
 * cancel. True if it is fine to go on. If saving fails for some photos, the program stays.
 */
async function confirmDiscard(): Promise<boolean> {
  if (!isDirty()) return true
  if (!win || asking || saving) return false
  asking = true
  try {
    const count = current!.data.photos.filter((p) => p.modified).length
    const { response } = await dialog.showMessageBox(win, {
      type: 'warning',
      title: t('unsaved.title'),
      message: t('unsaved.message', { count }),
      buttons: [t('unsaved.save'), t('unsaved.discard'), t('unsaved.cancel')],
      defaultId: 0,
      cancelId: 2,
      noLink: true
    })
    if (response === 2) return false
    if (response === 1) {
      log.info(`Unsaved changes discarded: ${count} photo(s)`)
      return true
    }
    const failed = await save()
    return failed !== null && failed.length === 0
  } finally {
    asking = false
  }
}

function setCoords(req: unknown): void {
  if (!current || saving || !validSetCoords(req)) return
  const changed =
    req.copied && req.coords
      ? pastePhotoData(current.data.photos, current.fileMeta, req.ids, req.coords, req.copied.address, req.copied.altitude)
      : req.from && req.coords
        ? shiftCoords(current.data.photos, current.fileMeta, req.ids, req.from, req.coords)
        : assignCoords(current.data.photos, current.fileMeta, req.ids, req.coords)
  if (!changed.length) return
  // How they were: one Undo step (§ 6.6); the photos of one drop onto a track join one step.
  const kind: UndoKind = req.group !== undefined ? 'track' : req.coords === null ? 'clear' : req.copied ? 'paste' : 'place'
  history.record(kind, changed.map((p) => current!.data.photos[p.id]!), req.group)
  refreshEditState()
  const to = req.coords ? formatCoords(changed[0]!.coords!) : 'none'
  log.verbose(
    `Coordinates set (not saved): ${changed.length} photo(s) → ${to}: ` +
      changed.map((p) => p.name).join(', ')
  )
  applyPhotos(changed)
}

/**
 * Alt+drag on the map, or the end of the sector dragged (tz.md, § 4.21): the photos with
 * coordinates get the point of what was shot and the direction to it.
 */
function setDirection(req: unknown): void {
  if (!current || saving || !validSetDirection(req)) return
  const changed = assignTarget(current.data.photos, current.fileMeta, req.ids, req.target)
  if (!changed.length) return
  history.record('direction', changed.map((p) => current!.data.photos[p.id]!))
  const t = changed[0]!.target!
  log.verbose(`Direction set (not saved): object ${t.lat}, ${t.lon} for ${changed.length} photo(s): ${changed.map((p) => `${p.name} ${p.direction}°`).join(', ')}`)
  applyPhotos(changed)
}

/**
 * The program's license and the licenses of the components (links in About): next to the .exe;
 * in development — LICENSE of the project and out/THIRD-PARTY-NOTICES.txt made by the build.
 */
async function openLicenseFile(which: 'license' | 'notices'): Promise<void> {
  const file = dev
    ? join(app.getAppPath(), which === 'license' ? 'LICENSE' : join('out', 'THIRD-PARTY-NOTICES.txt'))
    : join(dirname(process.execPath), which === 'license' ? 'LICENSE.txt' : 'THIRD-PARTY-NOTICES.txt')
  const err = await shell.openPath(file)
  if (err) {
    log.error(`Cannot open ${file}: ${err}`)
    if (win) void dialog.showMessageBox(win, { type: 'error', message: `${err}\n${file}`, buttons: [t('dialog.ok')] })
  }
}

/** The log folder (link in About): the log has old and new coordinates of every write (tz.md, § 6.9). */
async function openLogFolder(): Promise<void> {
  const err = await shell.openPath(paths.logs)
  if (err) {
    log.error(`Cannot open log folder ${paths.logs}: ${err}`)
    if (win) void dialog.showMessageBox(win, { type: 'error', message: err, buttons: [t('dialog.ok')] })
  }
}

/** Help → About: versions; the window links to the licenses. */
function aboutInfo(): AboutInfo {
  return {
    version: app.getVersion(),
    exiftoolVersion: exiftoolVer,
    exiftoolPath: settings.exiftoolPath,
    electron: process.versions.electron,
    node: process.versions.node
  }
}

async function openSettingsFile(): Promise<void> {
  try {
    if (ensureUserSettingsFile(paths.user, paths.schema, paths.defaults)) {
      log.info(`Settings file created: ${paths.user}`)
    }
    const err = await shell.openPath(paths.user)
    if (err) throw new Error(err)
    log.info(`Settings file opened: ${paths.user}`)
  } catch (e) {
    log.error(`Cannot open settings file ${paths.user}: ${String(e)}`)
    if (win) void dialog.showMessageBox(win, { type: 'error', message: String(e), buttons: [t('dialog.ok')] })
  }
}

/**
 * The frame Explorer shows for a video (tz.md, § 3.3.6), as PNG. Windows renders it with the
 * codecs of the system and keeps it in its own thumbnail cache.
 */
async function systemThumbnail(path: string, size: number): Promise<Buffer> {
  const img = await nativeImage.createThumbnailFromPath(path, { width: size, height: size })
  if (img.isEmpty()) throw new Error('empty system thumbnail')
  return img.toPNG()
}

/** "Open in Player" of the photo view (§ 4.14): the video in the default program of Windows. */
/** What the window asks for (tz.md, §§ 4.17–4.19): the context menu, the start screen, the grid size. */
async function windowAction(a: WindowAction): Promise<void> {
  if (a.type === 'openFolder') return chooseFolder()
  if (a.type === 'openRecent') return openRecent(a.folder)
  if (a.type === 'undo' || a.type === 'redo') return undoRedo(a.type)
  if (a.type === 'cancelSaveWait') {
    waitCancelled = true
    return
  }
  if (a.type === 'rememberPlace' || a.type === 'forgetPlace') {
    places = a.type === 'rememberPlace' ? addRecentPlace(places, a.place) : removeRecentPlace(places, a.place)
    saveAppState()
    return
  }
  if (a.type === 'setFavorites') {
    // One Undo step per change (tz.md, §§ 5.3, 6.6).
    history.recordFavorites(favorites)
    favorites = a.favorites
    saveAppState()
    refreshEditState()
    return
  }
  if (a.type === 'eggFound') {
    if (eggs?.has(a.id) && !foundEggs.some((f) => f.id === a.id)) {
      foundEggs = [...foundEggs, { id: a.id, date: new Date().toISOString() }]
      log.info(`Easter egg found: ${foundEggs.length} of ${eggs.count}`)
      saveAppState()
    }
    return
  }
  if (a.type === 'placeMenu') return showPlaceMenu(a.kind, a.x, a.y, { lat: a.lat, lon: a.lon }, a.canAssign)
  if (a.type === 'stripThumb') {
    stripThumb = validStripThumb(a.size)
    saveAppState()
    return
  }
  if (a.type === 'videoSound') {
    videoSound = a.sound
    return
  }
  if (a.type === 'gridThumb') {
    gridThumb = validGridThumb(a.size)
    saveAppState()
    return
  }
  showContextMenu(a.x, a.y)
}

/**
 * The context menu of the current photo (tz.md, § 4.19): the window has already selected it.
 * The editing items work as the Edit menu does — the window does them.
 */
function showContextMenu(x: number, y: number): void {
  const photos = current?.data.photos ?? []
  const photo = ui.current === null ? undefined : photos[ui.current]
  if (!win || !photo) return
  const picked = [...selection].map((id) => photos[id]).filter((p): p is Photo => !!p)
  const menu = buildContextMenu(t, contextItems(photo, picked, saving), (item) => {
    if (item === 'showInExplorer') shell.showItemInFolder(shownPath(photo))
    else if (item === 'openDefault') void openDefault(photo)
    else if (item === 'openGoogleMaps') void openGoogleMaps(photo.coords)
    else if (item === 'getAddress' || item === 'getAltitude') getFor(item === 'getAddress' ? 'address' : 'altitude', picked)
    else if (item === 'deleteAddress' || item === 'deleteAltitude') deleteData(item === 'deleteAddress' ? 'address' : 'altitude', picked)
    else win?.webContents.send(IPC.command, { type: item })
  })
  menu.popup({ window: win, x: Math.round(x), y: Math.round(y) })
}

/**
 * The menu of the mark or of a favourite place (tz.md, § 5.3): Google Maps is opened here, the
 * other items the window does.
 */
function showPlaceMenu(kind: PlaceMenuKind, x: number, y: number, at: LatLon, canAssign: boolean): void {
  if (!win) return
  const menu = buildPlaceMenu(t, kind, canAssign, (item) => {
    if (item === 'openGoogleMaps') void openGoogleMaps(at)
    else win?.webContents.send(IPC.command, { type: 'placeCommand', item })
  })
  menu.popup({ window: win, x: Math.round(x), y: Math.round(y) })
}

/** The point in Google Maps, in the browser (tz.md, 0.36.0): only on this click. */
async function openGoogleMaps(coords: LatLon | null): Promise<void> {
  if (!coords) return
  const { lat, lon } = coords
  await shell.openExternal(`https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lon.toFixed(6)}`)
}

/** The photo, video or track file in the program Windows opens it with (tz.md, § 4.19). */
async function openDefault(photo: Photo): Promise<void> {
  const path = shownPath(photo)
  const err = await shell.openPath(path)
  if (err) {
    log.error(`Cannot open ${path}: ${err}`)
    if (win) void dialog.showMessageBox(win, { type: 'error', message: `${err}\n${path}`, buttons: [t('dialog.ok')] })
  } else log.info(`Opened in the default program: ${path}`)
}

/** The file of the photo that is shown: the JPEG of a RAW+JPEG pair (tz.md, § 3.4). */
function shownPath(photo: Photo): string {
  const source = current?.sources[photo.id]
  return source ? shownSource(source).path : photo.path
}

async function openInPlayer(id: unknown): Promise<void> {
  const photo = typeof id === 'number' ? current?.data.photos[id] : undefined
  if (!photo?.video) return
  const err = await shell.openPath(photo.path)
  if (err) {
    log.error(`Cannot open ${photo.path} in the player: ${err}`)
    if (win) void dialog.showMessageBox(win, { type: 'error', message: `${err}\n${photo.path}`, buttons: [t('dialog.ok')] })
  } else log.info(`Opened in the player: ${photo.path}`)
}

/** Videos of live photos, a few kept in memory: the strip plays them again on every hover. */
const liveVideos = new Map<string, Promise<Buffer>>()

/**
 * The video of a live photo (tz.md, § 3.3.7): taken out of the file by exiftool, or the MOV of
 * the pair. Ranges are answered, as video players ask for them.
 */
async function serveLive(source: PhotoSource, range: string | null): Promise<Response> {
  const live = source.live
  if (!live) return new Response(null, { status: 404 })
  let p = liveVideos.get(source.path)
  if (!p) {
    p = live.kind === 'pair'
      ? readFile(live.video.path)
      : exiftool.binary(source.path, live.tag).then((b) => {
          if (!b) throw new Error('no video inside')
          return b
        })
    liveVideos.set(source.path, p)
    while (liveVideos.size > 8) liveVideos.delete(liveVideos.keys().next().value!)
  }
  try {
    const all = await p
    const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes', 'cache-control': 'no-store' }
    const part = byteRange(range, all.length)
    if (part) {
      if (part === 'bad') return new Response(null, { status: 416, headers: { 'content-range': `bytes */${all.length}` } })
      const { start, end } = part
      return new Response(new Uint8Array(all.subarray(start, end + 1)), {
        status: 206,
        headers: { ...headers, 'content-range': `bytes ${start}-${end}/${all.length}`, 'content-length': String(end - start + 1) }
      })
    }
    return new Response(new Uint8Array(all), { headers: { ...headers, 'content-length': String(all.length) } })
  } catch (e) {
    liveVideos.delete(source.path)
    log.verbose(`No live video for ${source.path}: ${String(e)}`)
    return new Response(null, { status: 404 })
  }
}

/** A video for the photo view (tz.md, § 4.14); while files are being written, it waits. */
async function serveVideo(source: PhotoSource, range: string | null): Promise<Response> {
  try {
    return await serveVideoFile(source.path, range, async () => {
      while (saving) await sleep(100)
    })
  } catch (e) {
    log.verbose(`Cannot read the video ${source.path}: ${String(e)}`)
    return new Response(null, { status: 404 })
  }
}

/** Thumbnails of tracks by path and colour: the colour changes when tracks are added or taken off. */
const trackThumbs = new Map<string, Promise<Buffer>>()

/** The shape of a track in its colour (tz.md, § 3.9.3), as a JPEG like the photo thumbnails. */
function trackThumbnail(source: PhotoSource, color: string): Promise<Buffer> {
  const key = `${source.path.toLowerCase()}|${color}`
  let p = trackThumbs.get(key)
  if (!p) {
    const data = source.track?.data
    p = data ? sharp(Buffer.from(trackPreviewSvg(data, color))).jpeg({ quality: 85 }).toBuffer() : Promise.reject(new Error('track not read'))
    trackThumbs.set(key, p)
    while (trackThumbs.size > 200) trackThumbs.delete(trackThumbs.keys().next().value!)
  }
  return p
}

function serveThumbnails(): void {
  protocol.handle(THUMB_SCHEME, async (req) => {
    const egg = parseEggUrl(req.url)
    if (egg !== null) {
      const jpeg = eggs?.photo(egg)
      return jpeg ? new Response(new Uint8Array(jpeg), { headers: { 'content-type': 'image/jpeg' } }) : new Response(null, { status: 404 })
    }
    const ref = parseThumbUrl(req.url)
    const item = ref && current?.data.generation === ref.generation ? current.sources[ref.id] : undefined
    if (!ref || !item) return new Response(null, { status: 404 })
    // Of a RAW+JPEG pair the JPEG is shown (tz.md, § 3.4).
    const source = shownSource(item)
    if (ref.live) return serveLive(item.live ? item : source, req.headers.get('range'))
    if (ref.video) return serveVideo(source, req.headers.get('range'))
    if (ref.full) {
      try {
        const full = await thumbnails.getFull(source)
        return full
          ? new Response(new Uint8Array(full.data), { headers: { 'content-type': full.type, 'cache-control': 'no-store', 'access-control-allow-origin': '*' } })
          : new Response(null, { status: 204, headers: { 'access-control-allow-origin': '*' } })
      } catch (e) {
        log.verbose(`No full image for ${source.path}: ${String(e)}`)
        return new Response(null, { status: 404 })
      }
    }
    if (source.preview === 'track') {
      const info = current?.data.photos[ref.id]?.track
      const colors = settings.tracks.colors
      try {
        const jpeg = await trackThumbnail(source, colors[(info?.color ?? 0) % colors.length]!)
        return new Response(new Uint8Array(jpeg), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' } })
      } catch {
        return new Response(null, { status: 404 })
      }
    }
    try {
      const jpeg = ref.large ? await thumbnails.getLarge(source) : await thumbnails.get(source)
      return new Response(new Uint8Array(jpeg), {
        headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' }
      })
    } catch (e) {
      log.verbose(`No thumbnail for ${source.path}: ${String(e)}`)
      return new Response(null, { status: 404 })
    }
  })
}

function createWindow(): BrowserWindow {
  // The place of the last run, if it is still on a display (tz.md, § 7.1).
  const areas = screen.getAllDisplays().map((d) => d.workArea)
  const place = windowState && windowOnScreen(windowState, areas) ? windowState : null
  if (windowState && !place) log.info('The saved window place is off screen: default place')
  const w = new BrowserWindow({
    ...(place ? { x: place.x, y: place.y, width: place.width, height: place.height } : { width: 1280, height: 860 }),
    title: windowTitle(),
    show: false,
    backgroundColor: WINDOW_BG,
    // The built program takes its icon from the .exe; in development it is set here.
    ...(dev ? { icon: join(app.getAppPath(), 'build', 'icon.png') } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  // The window place for the next run, whatever closes the window: the normal size, also when
  // maximized (tz.md, § 7.1).
  const keepPlace = (): void => {
    if (!w.isDestroyed()) windowState = { ...w.getNormalBounds(), maximized: w.isMaximized() }
  }
  w.on('move', keepPlace)
  w.on('resize', keepPlace)
  w.on('maximize', keepPlace)
  w.on('unmaximize', keepPlace)
  // maximize() also shows the window: both wait until the page is ready.
  w.once('ready-to-show', () => (place?.maximized ? w.maximize() : w.show()))
  // The title is set by main (folder, unsaved mark), not by the page.
  w.on('page-title-updated', (e) => e.preventDefault())
  // Closing the window (Exit, Alt+F4, ×) with unsaved changes asks first (tz.md, § 6.5).
  w.on('close', (e) => {
    keepPlace()
    if (closeConfirmed || (!isDirty() && !saving && !pendingPhotos().length)) return
    e.preventDefault()
    if (saving || asking) {
      restartOnQuit = false
      updateOnQuit = false
      return
    }
    void confirmExit().then((how) => {
      if (how === 'stay') {
        restartOnQuit = false
        updateOnQuit = false
        return
      }
      closeConfirmed = true
      if (how === 'background') void finishInBackground(w)
      else w.close()
    })
  })

  // Links (map attribution) open in the browser, never inside the window.
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  w.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  w.webContents.on('will-navigate', (e, url) => {
    if (dev && devUrl && url.startsWith(devUrl)) return
    e.preventDefault()
    if (/^https?:/.test(url)) void shell.openExternal(url)
  })

  if (dev && devUrl) void w.loadURL(devUrl)
  else void w.loadFile(join(__dirname, '../renderer/index.html'))
  return w
}

/** The progress window of the batch mode (tz.md, § 10): small, no menu. */
function createBatchWindow(): BrowserWindow {
  const w = new BrowserWindow({
    // The height follows the content (batch:fit): no empty space under a short text.
    useContentSize: true,
    width: 400,
    height: 150,
    minWidth: 320,
    minHeight: 100,
    maximizable: false,
    title: 'GeoPhotos',
    show: false,
    backgroundColor: WINDOW_BG,
    ...(dev ? { icon: join(app.getAppPath(), 'build', 'icon.png') } : {}),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  w.setMenu(null)
  w.once('ready-to-show', () => w.show())
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (dev && devUrl) void w.loadURL(`${devUrl}/batch.html`)
  else void w.loadFile(join(__dirname, '../renderer/batch.html'))
  return w
}

/**
 * Runs a batch in its progress window (tz.md, § 10) and waits until the window is closed.
 * Returns the exit code: 0 — all done, 1 — some errors, 3 — cancelled.
 */
async function runBatchWindow(paths: string[], opts: BatchOptions): Promise<number> {
  const w = createBatchWindow()
  await new Promise<void>((r) => w.webContents.once('did-finish-load', () => r()))
  let cancel = false
  let running = true
  const onCancel = (): void => {
    if (!cancel) log.info('Batch: cancelled by the user')
    cancel = true
  }
  ipcMain.on(IPC.batchCancel, onCancel)
  // Closing the window while it works is a Cancel; afterwards it just closes.
  w.on('close', (e) => {
    if (!running) return
    e.preventDefault()
    onCancel()
  })
  log.info(
    `Batch: ${paths.join(', ')}; address: ${opts.address}, altitude: ${opts.altitude}, ` +
      `subfolders: ${opts.subfolders}, overwrite: ${opts.overwrite}`
  )
  const outcome = await runBatch(
    paths,
    opts,
    {
      exiftool,
      reverse: (c) => geocoder.reverse(c),
      elevations: (points) => elevation.get(points),
      log,
      addressIntervalMs: geocoder.intervalMs,
      xmpOnly: settings.save.xmpOnly,
      agent: agentName(app.getVersion())
    },
    (p) => {
      if (w.isDestroyed()) return
      w.webContents.send(IPC.batchState, p)
      // The taskbar shows the progress too; unknown total — the moving bar.
      w.setProgressBar(p.total ? p.done / p.total : 2)
    },
    () => cancel
  )
  running = false
  ipcMain.off(IPC.batchCancel, onCancel)
  for (const f of outcome.failed) log.error(`Batch error: ${f.name}: ${f.error}`)
  log.info(
    `Batch done: written ${outcome.written}, skipped ${outcome.skipped}, errors ${outcome.failed.length}` +
      (outcome.cancelled ? ', cancelled' : '')
  )
  if (!w.isDestroyed()) {
    w.setProgressBar(-1)
    w.webContents.send(IPC.batchDone, outcome)
    if (outcome.failed.length) w.flashFrame(true)
    await new Promise<void>((r) => w.once('closed', () => r()))
  }
  return outcome.cancelled ? 3 : outcome.failed.length ? 1 : 0
}

/** The window background before the page paints: the same as --bg in style.css (tz.md, § 4.16). */
const WINDOW_BG = '#2b2b2b'

void app.whenReady().then(async () => {
  // A second start (tz.md, 0.35.0): it has handed its paths over and quits.
  if (secondInstance) return
  // The program is dark whatever the Windows theme: the menu bar, title bar, scrollbars and the
  // Windows dialogs too (tz.md, § 4.16).
  nativeTheme.themeSource = 'dark'
  // Before startup: the progress window of installing exiftool asks for its texts (tz.md, § 2.2).
  ipcMain.handle(IPC.batchInit, () => ({ strings }))
  // The batch window is as tall as its content, within limits: a long list of errors scrolls.
  ipcMain.on(IPC.batchFit, (e, h: unknown) => {
    const w = BrowserWindow.fromWebContents(e.sender)
    if (!w || w === win || typeof h !== 'number' || !Number.isFinite(h)) return
    const [width] = w.getContentSize()
    w.setContentSize(width!, Math.round(Math.min(Math.max(h, 100), 480)))
  })
  if (!(await startup())) {
    app.exit(1)
    return
  }

  // Batch mode (tz.md, § 10): the batch window only; wrong parameters are told and the program ends.
  if (batchArgs) {
    if ('error' in batchArgs) {
      log.error(`Batch mode: ${batchArgs.error}`)
      await dialog.showMessageBox({ type: 'error', title: 'GeoPhotos', message: t('batch.badArgs', { error: batchArgs.error }), buttons: [t('dialog.ok')] })
      app.exit(2)
      return
    }
    const { paths: list, ...opts } = batchArgs
    app.exit(await runBatchWindow(list, opts))
    return
  }

  // OpenStreetMap asks applications to identify themselves (tile usage policy).
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://tile.openstreetmap.org/*'] },
    (details, cb) => {
      details.requestHeaders['User-Agent'] = userAgent()
      cb({ requestHeaders: details.requestHeaders })
    }
  )

  serveThumbnails()
  ipcMain.handle(IPC.init, () => {
    // The window is ready: now the folder or photo from the launch parameter can be opened.
    const given = startupPaths
    const select = startupCurrent
    startupPaths = []
    startupCurrent = null
    // Folders and files given as parameters win over the last session (tz.md, § 7.2). When it is
    // over and nothing opened (the folder is gone, say), the start screen may show (§ 4.18).
    const idleAfter = (p: Promise<void>): void => void p.finally(() => {
      if (!current) win?.webContents.send(IPC.idle)
    })
    const firstRun = !given.length && !current && !lastSession && !recentFolders.length && !dev
    if (given.length) setImmediate(() => idleAfter(openPaths(given, select)))
    else if (!current && lastSession) setImmediate(() => idleAfter(restoreSession()))
    else if (firstRun) setImmediate(() => idleAfter(openDemoOnFirstRun()))
    // The window was reloaded (View → Reload in development): show the open folder again,
    // with its unsaved changes, which live in main.
    else if (current) {
      const data: FolderData = { ...current.data, selected: null }
      selection = new Set()
      setImmediate(() => {
        win?.webContents.send(IPC.folderLoaded, data)
        refreshEditState()
      })
    }
    return { ...initData(), opening: given.length > 0 || !!current || !!lastSession || (firstRun && demoFolder() !== null) }
  })
  // Folders and files dropped from Explorer (tz.md, § 3.1).
  ipcMain.handle(IPC.openPaths, (_e, list: unknown) => {
    if (Array.isArray(list)) void openPaths(list.filter((p): p is string => typeof p === 'string' && p !== ''))
  })
  ipcMain.handle(IPC.removePhotos, (_e, req: unknown) => removePhotos(req))
  ipcMain.handle(IPC.trackData, (_e, gen: unknown, id: unknown): TrackForMap | null => {
    if (!current || gen !== current.data.generation || typeof id !== 'number') return null
    const track = current.sources[id]?.track
    return track ? { data: track.data, zone: track.zone } : null
  })
  ipcMain.handle(IPC.setCoords, (_e, req: unknown) => setCoords(req))
  ipcMain.handle(IPC.setDirection, (_e, req: unknown) => setDirection(req))
  ipcMain.handle(IPC.setClock, (_e, req: unknown) => setClock(req))
  ipcMain.on(IPC.uiState, (_e, state: unknown) => {
    ui = validUiState(state) ?? ui
    selection = new Set(ui.ids)
    // The item names the filter in force, however it was switched (tz.md, § 4.9).
    if (ui.filter !== menuFilter) updateMenu(recentFolders)
    else refreshEditState()
  })
  ipcMain.on(IPC.modal, (_e, open: unknown) => {
    const locked = open === true
    if (locked === menuLocked) return
    menuLocked = locked
    updateMenu(recentFolders)
  })
  ipcMain.on(IPC.viewState, (_e, v: unknown) => {
    viewState = validViewState(v) ?? viewState
  })
  ipcMain.handle(IPC.openInPlayer, (_e, id: unknown) => openInPlayer(id))
  ipcMain.on(IPC.action, (_e, a: unknown) => {
    const action = validWindowAction(a)
    if (action) void windowAction(action)
  })
  ipcMain.handle(IPC.aboutInfo, () => aboutInfo())
  // The update in the status bar (tz.md, § 2.5): the release page, or exit and install.
  ipcMain.handle(IPC.updateApply, async () => {
    if (updateState?.kind === 'available') await shell.openExternal(releasePageUrl(updateState.version))
    else if (updateState?.kind === 'ready') {
      updateOnQuit = true
      win?.close()
    }
  })
  // Only known places: the window names a target, never a path.
  ipcMain.handle(IPC.aboutOpen, async (_e, target: unknown) => {
    if (target === 'license' || target === 'notices') await openLicenseFile(target)
    // The FAQ from the help (tz.md, § 4.15): in the browser, in the language of the program.
    else if (target === 'faq') await shell.openExternal(faqUrl(settings.language))
    else if (target === 'github') await shell.openExternal(REPO_URL)
  })
  // Ctrl+V (tz.md, §§ 4.10, 4.12.1): files copied in Explorer are added like a drop into the window;
  // otherwise the text, read in the language of the program (Wikipedia hemisphere words).
  ipcMain.handle(IPC.clipboardRead, async (): Promise<PasteData> => {
    const files = await clipboardFiles()
    if (files.length) {
      log.info(`Ctrl+V: ${files.length} file(s) from the clipboard`)
      if (!saving) void openPaths(files)
      return { kind: 'files' }
    }
    const text = await clipboard.readText()
    return { kind: 'text', text, coords: parsePaste(text, settings.language) ?? (await articleCoords(text)) }
  })
  ipcMain.handle(IPC.clipboardWrite, (_e, text: unknown) => {
    if (typeof text === 'string') clipboard.writeText(text)
  })
  // The name of a point for a new favourite place (tz.md, § 5.3): its address, or null.
  ipcMain.handle(IPC.placeName, async (_e, lat: unknown, lon: unknown) => {
    if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90) return null
    const res = await geocoder.reverse({ lat, lon })
    if (!res.ok) log.warn(`Name of a place: ${res.error}`)
    return res.ok ? addressName(res.address) : null
  })
  ipcMain.handle(IPC.search, async (_e, query: unknown) => {
    if (typeof query !== 'string' || !query.trim()) return { ok: true, places: [] }
    // Coordinates in any form Ctrl+V takes (tz.md, § 5.3): that point itself, without the service.
    const at = parsePaste(query, settings.language) ?? (await articleCoords(query))
    if (at) {
      log.info(`Place search: coordinates ${formatCoords(at)}`)
      return { ok: true, places: [{ name: formatCoords(at), lat: at.lat, lon: at.lon }] }
    }
    const res = await placeSearch.search(query.trim())
    if (res.ok) log.info(`Place search "${query.trim()}": ${res.places.length} result(s)`)
    else log.warn(`Place search "${query.trim()}" failed: ${res.error}`)
    return res
  })

  const saved = readState(paths.state)
  recentFolders = saved.recentFolders
  lastSession = saved.lastSession
  projects = saved.projects
  windowState = saved.window
  mapState = saved.map
  addFolder = saved.addFolder
  stripPosition = saved.stripPosition
  gridThumb = saved.gridThumb
  stripThumb = saved.stripThumb
  videoSound = saved.videoSound
  places = saved.places
  favorites = saved.favorites
  foundEggs = saved.eggs
  settingsAdded = saved.settingsAdded
  // What the next version compares the user file with (§ 8.3).
  settingsDefaults = defaultSettings(paths.defaults)
  // Settings that came with a newer version go into an existing user file once, with their
  // comments, so they can be found there (tz.md, §§ 4.20, 6.4).
  for (const name of ['save']) {
    if (settingsAdded.includes(name)) continue
    try {
      if (addUserSetting(paths.user, paths.schema, paths.defaults, name.split('.'))) log.info(`Setting added to ${paths.user}: ${name}`)
      settingsAdded = [...settingsAdded, name]
      saveAppState()
    } catch (e) {
      log.warn(`Cannot add setting ${name} to ${paths.user}: ${String(e)}`)
    }
  }
  // Recordings of illustrations (scripts/illustrations) never show an egg (tz.md, § 4.24); dev only.
  eggs = dev && process.env['GEOPHOTOS_NO_EGGS'] ? null : new Eggs(paths.eggs)
  updateJumpList()
  ui = { ...ui, mapMode: mapState?.thumbnails ? 'thumbs' : 'pins' }
  updateMenu(recentFolders)
  win = createWindow()
  win.on('closed', () => (win = null))
  // After the window is up: the check never delays the start (tz.md, § 2.5).
  if (settings.checkUpdates) {
    win.webContents.once('did-finish-load', () => {
      void checkForUpdates({
        userAgent: userAgent(),
        onState: (s) => {
          updateState = s
          win?.webContents.send(IPC.updateState, s)
        }
      })
    })
  }
})

// The progress window of installing exiftool closes before the main window opens (tz.md, § 2.2).
app.on('window-all-closed', () => {
  if (!installingExiftool) app.quit()
})
app.on('will-quit', () => {
  if (updateOnQuit) installAndRestart()
  else if (restartOnQuit) app.relaunch()
  // The batch mode does not touch the state of the main window (last folder, map…).
  if (!batchOnly) rememberSession()
  exiftool?.close()
})
