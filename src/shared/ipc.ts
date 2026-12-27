import type { EggForMap, FoundEgg } from './eggs'
import type { Strings } from './i18n'
import type { Address, FolderData, LatLon, Photo } from './photo'
import { validFavorites, validPlace, type Place, type SearchResult } from './search'
import type { MapSource, MarkerStyle } from './settings'
import type { TrackData } from './track'
import type { UpdateState } from './updates'

/** IPC channels between main and the window. All IPC names and payloads live here. */
export const IPC = {
  /** invoke, window → main: everything the window needs at start. */
  init: 'app:init',
  /** event, main → window: a folder is being read. */
  folderLoading: 'folder:loading',
  /** event, main → window: a folder was read. */
  folderLoaded: 'folder:loaded',
  /** invoke, window → main: folders and files dropped from Explorer (tz.md, § 3.1). */
  openPaths: 'paths:open',
  /** invoke, window → main: take photos off the strip (Del, tz.md, § 6.6). */
  removePhotos: 'photos:remove',
  /** invoke, window → main: the lines and points of a track of the strip (tz.md, § 3.9). */
  trackData: 'track:data',
  /** invoke, window → main: give photos new coordinates (not saved yet). */
  setCoords: 'photos:setCoords',
  setDirection: 'photos:setDirection',
  setClock: 'photos:setClock',
  /** event, main → window: some photos changed (coordinates, unsaved mark). */
  photosChanged: 'photos:changed',
  /** send, window → main: selection, filter and view mode (Save Selected, View menu, last session). */
  uiState: 'ui:state',
  /** Help or About is open in the window (true) or closed: the menu bar waits (tz.md, § 4.9). */
  modal: 'ui:modal',
  /** send, window → main: place of the map, tile source, strip scroll (kept for the next run). */
  viewState: 'ui:viewState',
  /** event, main → window: a command from the menu (View). */
  command: 'ui:command',
  /** send, window → main: the context menu, the start screen, the grid size (tz.md, 0.34.0). */
  action: 'ui:action',
  /** event, main → window: the recent folders changed (the start screen). */
  recent: 'ui:recent',
  /** event, main → window: nothing is being opened and nothing is open — the start screen may show (§ 4.18). */
  idle: 'ui:idle',
  /** event, main → window: how many points still wait for their address and altitude (§§ 5.5, 5.6). */
  queueState: 'queue:state',
  /** event, main → window: progress and result of saving. */
  saveState: 'save:state',
  /** invoke, window → main: find a place by name. */
  search: 'search:places',
  /** invoke, window → main: the name of a point from its address (a favourite made from a mark, tz.md, § 5.3). */
  placeName: 'search:placeName',
  /** invoke, window → main: open a video in the default program (photo view, tz.md, § 4.14). */
  openInPlayer: 'video:openInPlayer',
  /** invoke, window → main: data of Help → About. */
  aboutInfo: 'about:info',
  /** event, main → window: a new version is downloaded or released (tz.md, § 2.5). */
  updateState: 'update:state',
  /** invoke, window → main: the update in the status bar was clicked. */
  updateApply: 'update:apply',
  /** invoke, window → main: open a license file (links in About). */
  aboutOpen: 'about:open',
  /** invoke, batch window → main: the interface texts (tz.md, § 10). */
  batchInit: 'batch:init',
  /** event, main → batch window: progress. */
  batchState: 'batch:state',
  /** event, main → batch window: the result. */
  batchDone: 'batch:done',
  /** send, batch window → main: Cancel. */
  batchCancel: 'batch:cancel',
  /** send, batch window → main: the height its content needs — the window fits it (no empty space). */
  batchFit: 'batch:fit',
  /**
   * invoke, window → main: what Ctrl+V pastes (tz.md, § 4.12.1, 0.48.0) — files copied in Explorer
   * (main adds them to the project), or the text and the coordinates read from it.
   */
  clipboardRead: 'clipboard:read',
  /** invoke, window → main: put text into the clipboard (Ctrl+C). */
  clipboardWrite: 'clipboard:write'
} as const

/** The clipboard at Ctrl+V: files (already added by main) or text with the coordinates found in it. */
export type PasteData = { kind: 'files' } | { kind: 'text'; text: string; coords: LatLon | null }

export interface InitData {
  strings: Strings
  map: {
    sources: MapSource[]
    defaultSource: string
    initialView: { lat: number; lon: number; zoom: number }
    markers: MarkerStyle
    hoverThumbSize: number
    /** Longer side of a thumbnail on the map, px (tz.md, § 4.8.3). */
    thumbSize: number
    /** Place and zoom of the map at the end of the last run; null — the settings' initial view. */
    saved: { lat: number; lon: number; zoom: number } | null
    /** Thumbnails on the map at the end of the last run (§ 7.1). */
    thumbnails: boolean
  }
  /** Colours of tracks and the zoom from which waypoint names show (tz.md, § 3.9.5). */
  tracks: { colors: string[]; labelZoom: number }
  /** Scheme of thumbnail URLs: `${thumbScheme}://f<generation>/<photo id>`. */
  thumbScheme: string
  /** Locale of the regional format of the system: dates are shown in it (tz.md, § 4.13). */
  dateLocale: string
  /** Already known at start (tz.md, § 2.5); later ones come as events. */
  update: UpdateState | null
  /** Where the strip is, as at the end of the last run (tz.md, § 4.1). */
  stripPosition: StripPosition
  /** Size of the thumbnails in the grid, px (§ 4.17). */
  gridThumb: number
  /** The sound of videos in the photo view (§ 4.14). */
  videoSound: VideoSound
  /** Size of the thumbnails in the strip, px (§ 4.1). */
  stripThumb: number
  /** Recent folders, latest first (the start screen, § 4.18). */
  recent: string[]
  /** Places found and gone to, latest first (the search history, § 5.3). */
  places: Place[]
  /** Favourite places, in the order they were added (§ 5.3). */
  favorites: Place[]
  /** The easter eggs (tz.md, § 4.24) and those already found, in the order found. */
  eggs: { list: EggForMap[]; found: FoundEgg[] }
  /**
   * Something opens right after the start (launch parameters or the last session, § 7.1): the
   * start screen waits for it and does not flash; `idle` comes if nothing opened after all.
   */
  opening: boolean
}

/** What the window reports for the next run (tz.md, § 7.1): the map and the strip scroll. */
export interface ViewState {
  lat: number
  lon: number
  zoom: number
  /** Key of the tile source shown. */
  source: string
  /** Scroll of the strip, px. */
  scroll: number
}

/** Checks the view state coming from the window; null if it is not one. */
export function validViewState(v: unknown): ViewState | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
  const { lat, lon, zoom, source, scroll } = r
  if (!num(lat) || !num(lon) || !num(zoom) || !num(scroll) || typeof source !== 'string') return null
  if (Math.abs(lat) > 90 || zoom < 0 || scroll < 0) return null
  return { lat, lon, zoom, source, scroll }
}

export interface FolderLoading {
  folder: string
  /** Files are being added (tz.md, § 3.1): the strip stays as it is meanwhile. */
  adding?: boolean
}

/** A track for the map (tz.md, § 3.9): its lines and points, the time zone of its place. */
export interface TrackForMap {
  data: TrackData
  /** IANA time zone of the place of the track (local times); null — unknown. */
  zone: string | null
}

/** Del (tz.md, § 6.6): the selected items leave the strip. */
export interface RemovePhotosRequest {
  /** Generation the ids belong to: a request for an older strip is ignored. */
  generation: number
  ids: number[]
}

/** Checks a remove request coming from the window. */
export function validRemovePhotos(v: unknown): v is RemovePhotosRequest {
  if (!v || typeof v !== 'object') return false
  const r = v as Record<string, unknown>
  const ids = r['ids']
  return (
    Number.isInteger(r['generation']) &&
    Array.isArray(ids) &&
    ids.every((id) => Number.isInteger(id) && (id as number) >= 0)
  )
}

export interface SetCoordsRequest {
  ids: number[]
  /** null removes the coordinates (Del, tz.md, § 6.6). */
  coords: LatLon | null
  /** Ctrl+V of what Ctrl+C took from a photo (§ 4.10): its address and altitude go along. */
  copied?: { address: Address | null; altitude: number | null }
  /** Photos dropped onto a track come one by one: the same group is one Undo step (§ 6.6). */
  group?: number
  /** A group of the map was dragged from this point to `coords` (§ 4.7): each photo is shifted by as much. */
  from?: LatLon
}

/**
 * Alt+drag on the map, or the end of the sector dragged (tz.md, § 4.21): the point of what was shot
 * for these photos; each is turned to it.
 */
export interface SetDirectionRequest {
  ids: number[]
  target: LatLon
}

export function validSetDirection(v: unknown): v is SetDirectionRequest {
  if (!v || typeof v !== 'object') return false
  const r = v as Record<string, unknown>
  const ids = r['ids']
  const t = r['target']
  if (!t || typeof t !== 'object') return false
  const { lat, lon } = t as Record<string, unknown>
  return (
    Array.isArray(ids) &&
    ids.every((id) => Number.isInteger(id) && (id as number) >= 0) &&
    typeof lat === 'number' &&
    Number.isFinite(lat) &&
    Math.abs(lat) <= 90 &&
    typeof lon === 'number' &&
    Number.isFinite(lon)
  )
}

/**
 * A correction of a camera's clock, set by a drop with Shift (tz.md, § 3.9.8): the photo `id`
 * belongs where it was dropped — onto a track line (`coords`, where it goes on the line), or onto
 * the photo `target` of another camera (§ 3.9.9: taken at its time; `drop` — the coordinates the drop
 * gives by § 4.5, if any). `seconds` — the correction that puts it there.
 */
export interface SetClockRequest {
  generation: number
  id: number
  seconds: number
  coords?: LatLon
  target?: number
  drop?: { ids: number[]; coords: LatLon }
}

function validLatLon(v: unknown): v is LatLon {
  const c = v as Record<string, unknown> | null | undefined
  return (
    !!c &&
    typeof c === 'object' &&
    typeof c['lat'] === 'number' &&
    Number.isFinite(c['lat']) &&
    Math.abs(c['lat']) <= 90 &&
    typeof c['lon'] === 'number' &&
    Number.isFinite(c['lon'])
  )
}

export function validSetClock(v: unknown): v is SetClockRequest {
  if (!v || typeof v !== 'object') return false
  const r = v as Record<string, unknown>
  const int = (n: unknown): boolean => typeof n === 'number' && Number.isInteger(n)
  const id = (n: unknown): boolean => int(n) && (n as number) >= 0
  const drop = r['drop'] as Record<string, unknown> | undefined
  return (
    int(r['generation']) &&
    id(r['id']) &&
    int(r['seconds']) &&
    Math.abs(r['seconds'] as number) < 864000 &&
    // Onto a track line — its point; onto a photo — that photo.
    (r['coords'] !== undefined ? validLatLon(r['coords']) && r['target'] === undefined : id(r['target'])) &&
    (drop === undefined ||
      (!!drop &&
        typeof drop === 'object' &&
        Array.isArray(drop['ids']) &&
        drop['ids'].length > 0 &&
        drop['ids'].length <= 100000 &&
        drop['ids'].every(id) &&
        validLatLon(drop['coords'])))
  )
}

const ADDRESS_KEYS = ['country', 'countryCode', 'state', 'city', 'location'] as const

function validCopied(v: unknown): boolean {
  if (!v || typeof v !== 'object') return false
  const r = v as Record<string, unknown>
  const alt = r['altitude']
  if (alt !== null && !(typeof alt === 'number' && Number.isFinite(alt))) return false
  const a = r['address']
  if (a === null) return true
  if (!a || typeof a !== 'object') return false
  // No line breaks or control characters: they would become exiftool options (ExifTool.run).
  // eslint-disable-next-line no-control-regex
  return ADDRESS_KEYS.every((k) => { const s = (a as Record<string, unknown>)[k]; return typeof s === 'string' && !/[\u0000-\u001f\u007f\u2028\u2029]/.test(s) })
}

export interface PhotosChanged {
  /** Generation of the folder the photos belong to. */
  generation: number
  photos: Photo[]
}

/** Filter of the strip and the map by the status bar counter (tz.md, § 4.13). */
export type StripFilter = 'all' | 'coords' | 'noCoords' | 'modified'

/** What the main area shows: the map or the current photo (Space, View menu). */
export type ViewMode = 'map' | 'photo'

/** What stands for a photo on the map: a marker or its thumbnail (T, View menu; tz.md, § 4.8.3). */
export type MapMode = 'pins' | 'thumbs'

/** Where the strip is: under the map or left of it (View → Strip Position; tz.md, § 4.1). */
export type StripPosition = 'bottom' | 'left'

export function isStripPosition(v: unknown): v is StripPosition {
  return v === 'bottom' || v === 'left'
}

/** The volume of videos in the photo view, 0–1, and whether the sound is off (tz.md, § 4.14). */
export interface VideoSound {
  volume: number
  muted: boolean
}

/** Checks the sound from the window or the state file; full volume if it is not one. */
export function validVideoSound(v: unknown): VideoSound {
  const r = v && typeof v === 'object' ? (v as Record<string, unknown>) : {}
  const volume = r['volume']
  return {
    volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? volume : 1,
    muted: r['muted'] === true
  }
}

export interface UiState {
  ids: number[]
  /** The photo of the status bar, followed by the map and the photo view. */
  current: number | null
  filter: StripFilter
  view: ViewMode
  mapMode: MapMode
  /** The strip fills the window instead of the map (G, View → Grid; tz.md, § 4.17). */
  grid: boolean
}

/** What the window asks main to do (tz.md, §§ 4.17–4.19). */
export type WindowAction =
  /** The context menu of the current photo, at this point of the window. */
  | { type: 'contextMenu'; x: number; y: number }
  | { type: 'openFolder' }
  | { type: 'openRecent'; folder: string }
  | { type: 'gridThumb'; size: number }
  | { type: 'stripThumb'; size: number }
  /** The volume of videos was changed in the player's panel (tz.md, § 4.14): kept. */
  | { type: 'videoSound'; sound: VideoSound }
  /** A found place was gone to, or taken out of the search history (tz.md, § 5.3). */
  | { type: 'rememberPlace'; place: Place }
  | { type: 'forgetPlace'; place: Place }
  /** The favourite places changed in the window (§ 5.3): kept, and one Undo step (§ 6.6). */
  | { type: 'setFavorites'; favorites: Place[] }
  /** The menu of the mark or of a favourite place at this point of the window (§ 5.3); `canAssign` — there are selected photos to assign to it. */
  | { type: 'placeMenu'; kind: PlaceMenuKind; x: number; y: number; lat: number; lon: number; canAssign: boolean }
  /** Ctrl+Z, Ctrl+Y (tz.md, § 6.6). */
  | { type: 'undo' }
  | { type: 'redo' }
  /** Esc while saving waits for addresses and altitudes (tz.md, § 5.5, 0.49.0): saving is cancelled. */
  | { type: 'cancelSaveWait' }
  /** An easter egg was found (tz.md, § 4.24): kept with the date. */
  | { type: 'eggFound'; id: number }

/** Checks an action coming from the window; null if it is not one. */
export function validWindowAction(v: unknown): WindowAction | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
  switch (r['type']) {
    case 'contextMenu':
      return num(r['x']) && num(r['y']) ? { type: 'contextMenu', x: r['x'], y: r['y'] } : null
    case 'openFolder':
      return { type: 'openFolder' }
    case 'undo':
      return { type: 'undo' }
    case 'redo':
      return { type: 'redo' }
    case 'cancelSaveWait':
      return { type: 'cancelSaveWait' }
    case 'eggFound':
      return Number.isInteger(r['id']) ? { type: 'eggFound', id: r['id'] as number } : null
    case 'openRecent':
      return typeof r['folder'] === 'string' && r['folder'] ? { type: 'openRecent', folder: r['folder'] } : null
    case 'rememberPlace':
    case 'forgetPlace': {
      const place = validPlace(r['place'])
      return place ? { type: r['type'], place } : null
    }
    case 'setFavorites':
      return Array.isArray(r['favorites']) ? { type: 'setFavorites', favorites: validFavorites(r['favorites']) } : null
    case 'placeMenu':
      return (r['kind'] === 'mark' || r['kind'] === 'favorite') && num(r['x']) && num(r['y']) && num(r['lat']) && num(r['lon']) && Math.abs(r['lat']) <= 90
        ? { type: 'placeMenu', kind: r['kind'], x: r['x'], y: r['y'], lat: r['lat'], lon: r['lon'], canAssign: r['canAssign'] === true }
        : null
    case 'gridThumb':
      return num(r['size']) ? { type: 'gridThumb', size: r['size'] } : null
    case 'stripThumb':
      return num(r['size']) ? { type: 'stripThumb', size: r['size'] } : null
    case 'videoSound':
      return { type: 'videoSound', sound: validVideoSound(r['sound']) }
    default:
      return null
  }
}

export type WindowCommand =
  | { type: 'toggleView' }
  | { type: 'showOnMap' }
  | { type: 'toggleThumbnails' }
  | { type: 'toggleGrid' }
  /** After Undo or Redo (§ 6.6): these photos become selected; the note says what was done. */
  | { type: 'showPhotos'; ids: number[]; note: string }
  | { type: 'setStripPosition'; position: StripPosition }
  /** View → Filter: … (tz.md, § 4.9): the next filter, as F does. */
  | { type: 'nextFilter' }
  | { type: 'copyCoords' }
  /** «Set Direction…» of the photo's menu (tz.md, § 4.21): the window waits for the point. */
  | { type: 'setDirection' }
  | { type: 'pasteCoords' }
  | { type: 'clearCoords' }
  | { type: 'removeFromStrip' }
  | { type: 'selectAll' }
  | { type: 'toggleHelp' }
  | { type: 'showAbout' }
  /** Ctrl+F, Edit → Find Place (§ 5.3): the search field with the list of places. */
  | { type: 'findPlace' }
  /** An item of the mark's or a favourite's menu was chosen (§ 5.3); the window does it. */
  | { type: 'placeCommand'; item: PlaceMenuItem }
  /** The favourite places after Undo or Redo (§ 6.6); the note says what was done. */
  | { type: 'setFavorites'; favorites: Place[]; note: string }

/** Whose menu (tz.md, § 5.3): the mark on the map or a favourite place. */
export type PlaceMenuKind = 'mark' | 'favorite'

export type PlaceMenuItem = 'assignSelected' | 'copyCoords' | 'openGoogleMaps' | 'addFavorite' | 'removeMark' | 'rename' | 'removeFavorite'

/** The items of the menu (§ 5.3); the first assigns the selected photos to the place (§ 4.4.2). */
export function placeMenuItems(kind: PlaceMenuKind): PlaceMenuItem[] {
  return kind === 'mark'
    ? ['assignSelected', 'copyCoords', 'openGoogleMaps', 'addFavorite', 'removeMark']
    : ['assignSelected', 'copyCoords', 'openGoogleMaps', 'rename', 'removeFavorite']
}

/** Help → About (tz.md, § 4.9). */
export interface AboutInfo {
  version: string
  exiftoolVersion: string
  exiftoolPath: string
  electron: string
  node: string
}

/** What a link in About opens; main knows the paths, the window only names the target. */
export type AboutTarget = 'license' | 'notices' | 'faq' | 'github'

/** Saving (tz.md, § 6.8): n of N while it goes, then the result. */
export type SaveState =
  | { phase: 'progress'; done: number; total: number }
  /** Saving waits until the addresses and altitudes are found (§§ 5.5, 5.6): how many are left. */
  | { phase: 'waiting'; left: number }
  /** The wait was cancelled by Esc (§ 5.5, 0.49.0): nothing was saved. */
  | { phase: 'cancelled' }
  | { phase: 'done'; saved: number; failed: number }
  /** A utility of Tools → Utilities runs (tz.md, § 6.10): the overlay says what; the window waits. */
  | { phase: 'utility'; text: string }
  /** The utility ended: the result in the status bar. */
  | { phase: 'utilityDone'; text: string }

/** Addresses and altitudes still to find: points left and about how long, seconds (§§ 5.5, 5.6). */
export interface QueueState {
  address: number
  altitude: number
  seconds: number
}

/** Progress of the batch mode (tz.md, § 10): the phase, steps, about how long is left. */
export interface BatchState {
  /** xiftool — installing exiftool (tz.md, § 2.2): phaseDone / phaseTotal are megabytes. */
  phase: 'scan' | 'address' | 'altitude' | 'write' | 'exiftool'
  done: number
  total: number
  phaseDone: number
  phaseTotal: number
  seconds: number | null
}

/** Result of the batch mode. */
export interface BatchDone {
  written: number
  skipped: number
  failed: { name: string; error: string }[]
  cancelled: boolean
}

export type { FolderData, SearchResult }

export const THUMB_SCHEME = 'thumb'

/** Thumbnail of the strip, or with `large` the image of the photo view. */
export function thumbUrl(generation: number, id: number, large = false): string {
  return `${THUMB_SCHEME}://f${generation}/${id}${large ? '/large' : ''}`
}

/** The short video of a live photo (tz.md, § 3.3.7), served the same way as the thumbnails. */
export function liveUrl(generation: number, id: number): string {
  return `${THUMB_SCHEME}://f${generation}/${id}/live`
}

/**
 * A video of the strip, played in the photo view (tz.md, § 4.14). `version` grows when the file was
 * written meanwhile, so the player does not mix the old and the new one.
 */
export function videoUrl(generation: number, id: number, version = 0): string {
  return `${THUMB_SCHEME}://f${generation}/${id}/video${version ? `?${version}` : ''}`
}

/**
 * The photo at its full size, for zooming in the photo view (tz.md, § 4.14.1 «Увеличение в просмотре
 * фото»); the answer is empty (204) when the image of the photo view already is the best there is.
 */
export function fullUrl(generation: number, id: number): string {
  return `${THUMB_SCHEME}://f${generation}/${id}/full`
}

/** Parses a thumbnail URL back; null if it is not one. */
export function parseThumbUrl(
  url: string
): { generation: number; id: number; large: boolean; live: boolean; full: boolean; video: boolean } | null {
  const m = /^thumb:\/\/f(\d+)\/(\d+)(\/large|\/live|\/full|\/video)?\/?(?:\?\d+)?$/.exec(url)
  return m
    ? { generation: Number(m[1]), id: Number(m[2]), large: m[3] === '/large', live: m[3] === '/live', full: m[3] === '/full', video: m[3] === '/video' }
    : null
}

/** Checks a set-coordinates request coming from the window. */
export function validSetCoords(v: unknown): v is SetCoordsRequest {
  if (!v || typeof v !== 'object') return false
  const r = v as Record<string, unknown>
  const c = r['coords']
  const ids = r['ids']
  if (!Array.isArray(ids) || !ids.every((id) => Number.isInteger(id) && (id as number) >= 0)) return false
  if (r['from'] !== undefined && (c === null || r['copied'] !== undefined || !validPoint(r['from']))) return false
  if (r['copied'] !== undefined && (c === null || !validCopied(r['copied']))) return false
  if (r['group'] !== undefined && !(typeof r['group'] === 'number' && Number.isFinite(r['group']))) return false
  return c === null || validPoint(c)
}

function validPoint(v: unknown): v is LatLon {
  if (!v || typeof v !== 'object') return false
  const c = v as Record<string, unknown>
  return (
    typeof c['lat'] === 'number' &&
    typeof c['lon'] === 'number' &&
    Number.isFinite(c['lat']) &&
    Number.isFinite(c['lon']) &&
    Math.abs(c['lat']) <= 90
  )
}

const FILTERS: readonly StripFilter[] = ['all', 'coords', 'noCoords', 'modified']

/** Checks the UI state coming from the window; null if it is not one. */
export function validUiState(v: unknown): UiState | null {
  if (!v || typeof v !== 'object') return null
  const r = v as Record<string, unknown>
  const ids = r['ids']
  const current = r['current']
  if (!Array.isArray(ids) || !ids.every((id) => Number.isInteger(id) && (id as number) >= 0)) return null
  if (current !== null && !(Number.isInteger(current) && (current as number) >= 0)) return null
  if (!FILTERS.includes(r['filter'] as StripFilter)) return null
  if (r['view'] !== 'map' && r['view'] !== 'photo') return null
  if (r['mapMode'] !== 'pins' && r['mapMode'] !== 'thumbs') return null
  if (typeof r['grid'] !== 'boolean') return null
  return {
    ids: ids as number[],
    current: current as number | null,
    filter: r['filter'] as StripFilter,
    view: r['view'],
    mapMode: r['mapMode'],
    grid: r['grid']
  }
}
