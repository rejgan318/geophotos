import { constants, existsSync, rmSync } from 'node:fs'
import { access, readFile, rename, writeFile } from 'node:fs/promises'
import { missingEoiAt, NO_EOI } from '@shared/jpeg-eoi'
import { addressText, formatCoords, type CoordSource, type LatLon, type Photo } from '@shared/photo'
import { writePlan, writeResult, type WriteStep } from '@shared/write-plan'
import { historyArgs, historyOf, historyWhen } from '@shared/xmp-history'
import type { ExifTool } from './exiftool'
import { rereadCoords, type PhotoSource, type RereadCoords } from './folder'
import { filesOfItem, pairMeta } from './raw-jpeg'

/** What exiftool says of a JPEG XL file that is only the picture, without the container of the format. */
const BARE_JXL = 'Will wrap JXL codestream'

/** Logging used by saving; main passes electron-log, tests a stub. */
export interface SaveLog {
  info(msg: string): void
  error(msg: string): void
}

export interface SaveItem {
  photo: Photo
  source: PhotoSource
  /** Coordinates in the file before writing (for the log, tz.md, § 6.9). */
  old: LatLon | null
}

export interface SaveFailure {
  id: number
  name: string
  error: string
}

export interface SaveOutcome {
  /** Written photos with coordinates read back from the files (§ 6.8). */
  saved: { id: number; photo: Photo; source: PhotoSource }[]
  failed: SaveFailure[]
}

function coordsText(c: LatLon | null): string {
  return c ? formatCoords(c) : 'none'
}

/** Why a file cannot be written, found before exiftool runs (exiftool would leave a temp file). */
async function checkWritable(step: WriteStep): Promise<string | null> {
  if (step.create) return null
  try {
    await access(step.path, constants.W_OK)
    return null
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return `File not found: ${step.path}`
    if (code === 'EPERM' || code === 'EACCES') return `File is read-only or access is denied: ${step.path}`
    return `${String(e)}: ${step.path}`
  }
}

/**
 * Runs one write; throws with the reason. A temp file left by exiftool is removed. With `agent`,
 * the XMP of the step gets the mark of the program in its edit history (tz.md, § 6.11). `log` hears of
 * a repaired file (§ 6.3).
 */
export async function runStep(exiftool: ExifTool, step: WriteStep, agent?: string, log?: Pick<SaveLog, 'info'>): Promise<void> {
  const reason = await checkWritable(step)
  if (reason) throw new Error(reason)
  let args = step.args
  if (agent) {
    const existing = step.create ? [] : historyOf((await exiftool.json(['-n', '-struct', '-XMP-xmpMM:History', step.path]))[0])
    args = [...args, ...historyArgs(existing, agent, historyWhen(new Date()), step.create)]
  }
  let res = await writeFileTags(exiftool, args, step.path)
  // A bare JPEG XL picture has no place for metadata: exiftool asks for leave (-m) to put it into the
  // container of the format. The picture itself stays as it is.
  if (!res.ok && res.error.includes(BARE_JXL)) res = await writeFileTags(exiftool, ['-m', ...args], step.path)
  if (res.ok) return
  if (!step.create && res.error.includes(NO_EOI) && (await writeRepaired(exiftool, args, step.path))) {
    log?.info(`Repaired: ${step.path}: the missing end-of-image marker (FF D9) was added before the Samsung block; the picture is the same`)
    return
  }
  throw new Error(res.error)
}

/** Writes by exiftool; a temp file left by it is removed. */
async function writeFileTags(exiftool: ExifTool, args: readonly string[], path: string): Promise<ReturnType<typeof writeResult>> {
  const tmp = `${path}_exiftool_tmp`
  // Left by an earlier failure: exiftool refuses to write while it exists.
  if (existsSync(tmp)) rmSync(tmp, { force: true })
  try {
    const { stdout, stderr } = await exiftool.run([...args, path])
    return writeResult(stdout.toString('utf8'), stderr)
  } finally {
    if (existsSync(tmp)) rmSync(tmp, { force: true })
  }
}

/**
 * A Samsung JPEG without the end-of-image marker (tz.md, § 6.3): the marker is added in a copy, the
 * copy is written, and only then takes the place of the file. False — not such a file; it stays.
 */
async function writeRepaired(exiftool: ExifTool, args: readonly string[], path: string): Promise<boolean> {
  const data = await readFile(path)
  const at = missingEoiAt(data)
  if (at === null) return false
  const copy = `${path}_geophotos_tmp`
  try {
    await writeFile(copy, Buffer.concat([data.subarray(0, at), Buffer.from([0xff, 0xd9]), data.subarray(at)]))
    const res = await writeFileTags(exiftool, args, copy)
    if (!res.ok) throw new Error(res.error)
    await rename(copy, path)
    return true
  } finally {
    if (existsSync(copy)) rmSync(copy, { force: true })
  }
}

/**
 * Writes the coordinates of the photos one by one (tz.md, § 6): each file by its plan; a photo
 * whose write fails is reported and keeps its unsaved coordinates. The written photos are read
 * again (§ 6.8). Each write goes to the log with old and new coordinates (§ 6.9). `agent` — the
 * program as it marks itself in the XMP edit history (§ 6.11, "GeoPhotos <version>"); none — no mark.
 */
export async function savePhotos(
  exiftool: ExifTool,
  items: readonly SaveItem[],
  log: SaveLog,
  onProgress?: (done: number, total: number) => void,
  opts: { xmpOnly?: boolean; agent?: string } = {}
): Promise<SaveOutcome> {
  const written: SaveItem[] = []
  const failed: SaveFailure[] = []
  let done = 0
  for (const item of items) {
    const { photo, source } = item
    try {
      // Both files of a RAW+JPEG pair get the same (§ 3.4), each by its own rules.
      const files = filesOfItem(photo, source)
      if (!photo.coords) for (const f of files) checkRemovable(f.source, f.photo.coordSource, !!opts.xmpOnly)
      // The direction goes with the coordinates (§ 4.21); none removes an old one.
      const write = { direction: photo.direction ?? null, target: photo.target ?? null, xmpOnly: !!opts.xmpOnly }
      // The MOV of an iPhone Live Photo gets the same as the photo (tz.md, § 3.3.7).
      const steps = files.flatMap(({ source: s }) => [
        ...writePlan(s, photo.coords, photo.address, photo.altitude, write),
        ...(s.live?.kind === 'pair' ? writePlan(s.live.video, photo.coords, photo.address, photo.altitude, write) : [])
      ])
      for (const step of steps) await runStep(exiftool, step, opts.agent, log)
      written.push(item)
      log.info(
        `${photo.coords ? 'Coordinates written' : 'Coordinates removed'}: ${photo.path}; old: ${coordsText(item.old)}; new: ${coordsText(photo.coords)}; ` +
          `address: ${photo.address ? addressText(photo.address) || '(empty)' : 'none'}; ` +
          `altitude: ${photo.altitude === null ? 'none' : `${photo.altitude} m`}; ` +
          `direction: ${photo.direction === undefined ? 'none' : `${photo.direction}°`}; ` +
          `object: ${photo.target ? coordsText(photo.target) : 'none'}; ` +
          `to: ${steps.map((s) => (s.create ? `${s.path} (created)` : s.path)).join(', ')}`
      )
    } catch (e) {
      const error = e instanceof Error ? e.message : String(e)
      failed.push({ id: photo.id, name: photo.name, error })
      log.error(`Write error: ${photo.path}: ${error}; coordinates not saved: ${coordsText(photo.coords)}`)
    }
    onProgress?.(++done, items.length)
  }

  const reread = await rereadCoords(exiftool, written.flatMap((w) => filesOfItem(w.photo, w.source).map((f) => f.source)))
  let next = 0
  const saved = written.map((w) => {
    const r = reread[next++]!
    const { pair, ...own } = w.source
    if (!pair) return { id: w.photo.id, photo: withReread(w.photo, r), source: sourceAfter(own, r) }
    const j = reread[next++]!
    return {
      id: w.photo.id,
      photo: withReread(w.photo, pairMeta(r, j)),
      source: {
        ...sourceAfter(own, r),
        pair: { raw: withReread(pair.raw, r), jpeg: withReread(pair.jpeg, j), source: sourceAfter(pair.source, j) }
      }
    }
  })
  return { saved, failed }
}

/**
 * Throws when the coordinates of a file cannot be removed: a RAW file, or a video exiftool cannot
 * write, is never changed (tz.md, §§ 6.4, 3.3.6), nor is a GPS track of a video removed (§ 6.6).
 * `from` — where the file has them; null — it has none.
 */
function checkRemovable(source: PhotoSource, from: CoordSource | null, xmpOnly: boolean): void {
  if (source.write === 'xmp' && from !== null && from !== 'sidecar') {
    throw new Error(
      source.video
        ? 'The coordinates are inside the video file, which the program cannot change'
        : 'The coordinates are inside the RAW file, which the program never changes'
    )
  }
  if (from === 'track') throw new Error('The coordinates are in the GPS track of the video, which the program does not remove')
  // save.xmpOnly (§ 6.4): no file is changed, so coordinates inside one stay.
  if (xmpOnly && source.write === 'file' && source.innerCoords) {
    throw new Error('The coordinates are inside the file, which is not changed while save.xmpOnly is on')
  }
}

/** The source of a file after it was written: what its XMP files hold now. */
function sourceAfter(source: PhotoSource, r: RereadCoords): PhotoSource {
  return {
    ...source,
    xmpCoords: r.xmpCoords,
    innerCoords: r.innerCoords,
    sidecar: source.sidecar ? { ...source.sidecar, exists: r.sidecarExists, coords: r.sidecarCoords } : null,
    fullSidecar: { path: source.fullSidecar?.path ?? `${source.path}.xmp`, exists: r.fullSidecarExists, coords: r.fullSidecarCoords }
  }
}

/** The photo with what was read back from its files. */
function withReread(photo: Photo, r: Pick<RereadCoords, 'coords' | 'coordSource' | 'address' | 'altitude' | 'direction' | 'target'>): Photo {
  const { direction: _was, target: _at, ...rest } = photo
  return {
    ...rest,
    coords: r.coords,
    coordSource: r.coordSource,
    address: r.address,
    altitude: r.altitude,
    ...(r.direction !== undefined ? { direction: r.direction } : {}),
    ...(r.target !== undefined ? { target: r.target } : {}),
    modified: false
  }
}
