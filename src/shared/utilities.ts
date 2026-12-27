import { ADDRESS_TAGS } from './metadata'

/**
 * exiftool utilities (tz.md, § 6.10, 0.52.0): Tools → Utilities — commands of exiftool for the
 * selected photos. The program adds the paths of the files to the arguments and nothing else.
 */

/** The built-in utilities, in the order of the submenu; names come from the locale (`utility.<id>`). */
export const BUILTIN_UTILITIES = ['showAllMetadata', 'removeAllExceptLocation', 'removeMotionVideo', 'writeClockCorrections'] as const
export type BuiltinUtility = (typeof BUILTIN_UTILITIES)[number]

/** A utility of the settings (`utilities`, tz-config.md): run exactly as written, RAW included. */
export interface UserUtility {
  name: string
  args: string[]
  readOnly?: boolean
  showOutput?: boolean
}

/** One utility to run: a built-in one or one of the settings (by its index). */
export type UtilityRef = { builtin: BuiltinUtility } | { user: number }

export interface UtilitySpec {
  /** Changes nothing: no confirmation, no reading the files again. */
  readOnly: boolean
  /** The output is opened as a text file. */
  showOutput: boolean
}

export const BUILTIN_SPEC: Record<BuiltinUtility, UtilitySpec> = {
  showAllMetadata: { readOnly: true, showOutput: true },
  removeAllExceptLocation: { readOnly: false, showOutput: false },
  removeMotionVideo: { readOnly: false, showOutput: false },
  // The corrections of the cameras' clocks into the files (§ 6.10): all photos of the project with
  // a correction, not the selected ones; its own question and plan (clock-write.ts).
  writeClockCorrections: { readOnly: false, showOutput: false }
}

/** All tags by group, with the names the arguments of a utility use (`-GPSLatitude`). */
export const SHOW_ALL_ARGS = ['-a', '-u', '-g1', '-s']

/** The address as GeoPhotos keeps it (XMP) and the older IPTC fields it reads (tz.md, § 5.5). */
const ADDRESS_KEEP = [...Object.values(ADDRESS_TAGS.xmp), ...Object.values(ADDRESS_TAGS.iptc)]

/**
 * Remove All Metadata Except Location (tz.md, § 6.10; author's decision 2026-12-02): everything goes
 * but the place — coordinates, altitude, direction, subject (all of EXIF GPS and its XMP), the
 * address — the date and time of shooting, the orientation and the colour profile (without them
 * the picture itself changes), and what is the content of the photo, not data about it: the HDR
 * gain map and the video of a Motion Photo with their XMP (MPF, the trailer).
 */
export const REMOVE_ALL_ARGS = [
  '-overwrite_original',
  '-all=',
  '--ICC_Profile:all',
  '--MPF:all',
  '--Trailer:all',
  '-tagsFromFile',
  '@',
  '-GPS:all',
  '-XMP-exif:GPS*',
  ...ADDRESS_KEEP.map((t) => `-${t}`),
  '-EXIF:DateTimeOriginal',
  '-EXIF:CreateDate',
  '-EXIF:OffsetTime*',
  '-EXIF:SubSecTimeOriginal',
  '-EXIF:SubSecTimeDigitized',
  '-XMP-exif:DateTimeOriginal',
  '-XMP-xmp:CreateDate',
  '-XMP-photoshop:DateCreated',
  '-Orientation',
  '-XMP-hdrgm:all',
  '-XMP-HDRGainMap:all',
  '-XMP-GCamera:all',
  '-XMP-GContainer:all'
]

/**
 * Arguments a utility of the settings may not have: they belong to the `-stay_open` exchange with
 * exiftool, or read further arguments from a file; with them one command would turn into others.
 */
export function forbiddenArg(args: readonly string[]): string | null {
  for (const a of args) {
    const low = a.toLowerCase()
    if (/^-execute\d*$/.test(low) || low === '-stay_open' || low === '-@' || low === '-common_args') return a
  }
  return null
}

/** What became of one file. */
export type FileOutcome = 'changed' | 'unchanged' | 'read' | 'skipped' | 'error'

/**
 * The result of one exiftool command on one file, from its summary lines ("1 image files updated")
 * and errors. A read-only utility reads; an error anywhere is an error.
 */
export function outcomeOf(stdout: string, stderr: string, readOnly: boolean): { outcome: FileOutcome; message: string | null } {
  const error = stderr.split(/\r?\n/).find((l) => /^Error\b/i.test(l.trim()))
  if (error) return { outcome: 'error', message: error.trim() }
  if (/\b[1-9]\d* files? weren't updated due to errors/i.test(stdout)) return { outcome: 'error', message: firstLine(stderr) }
  if (readOnly) return { outcome: 'read', message: null }
  if (/\b[1-9]\d* (image )?files? (updated|created)/i.test(stdout)) return { outcome: 'changed', message: null }
  return { outcome: 'unchanged', message: firstLine(stderr) }
}

function firstLine(s: string): string | null {
  const l = s.split(/\r?\n/).find((x) => x.trim())
  return l ? l.trim() : null
}

/** Counts of the outcomes, for the status bar. */
export function countOutcomes(outcomes: readonly FileOutcome[]): Record<FileOutcome, number> {
  const n: Record<FileOutcome, number> = { changed: 0, unchanged: 0, read: 0, skipped: 0, error: 0 }
  for (const o of outcomes) n[o]++
  return n
}

/** An item of the Google Container directory (XMP-GContainer): the parts of the file, in order. */
export interface ContainerItem {
  Mime?: string
  Semantic?: string
  Length?: number
  Padding?: number
  Label?: string
  URI?: string
}

/**
 * Where the video of a Motion Photo starts (tz.md, § 6.10: Remove Motion Photo Video): it is the
 * last part of the file, so it starts its length before the end. Google Motion Photo gives the
 * length in the Container directory (the MotionPhoto item, which must be the last); the older
 * MicroVideo — as MicroVideoOffset. The items that stay are the directory without the video.
 * Anything else (Samsung's own trailer, a directory with the video not last) — not supported.
 */
export type MotionCut =
  | { ok: true; offset: number; length: number; tag: 'MotionPhotoVideo' | 'EmbeddedVideo'; keep: ContainerItem[] | null }
  | { ok: false; reason: 'none' | 'unsupported' | 'layout' }

export function motionCut(size: number, rec: Record<string, unknown>): MotionCut {
  const dir = rec['ContainerDirectory']
  const on = (v: unknown): boolean => v === 1 || v === '1' || v === true
  if (Array.isArray(dir) && dir.length) {
    const items = dir.map((d) => ((d as { Item?: ContainerItem }).Item ?? {}) as ContainerItem)
    const at = items.findIndex((i) => i.Semantic === 'MotionPhoto')
    if (at < 0) return on(rec['MotionPhoto']) ? { ok: false, reason: 'layout' } : noVideo(rec)
    const length = Number(items[at]!.Length)
    if (at !== items.length - 1 || !Number.isInteger(length) || length <= 0 || length >= size) return { ok: false, reason: 'layout' }
    return { ok: true, offset: size - length, length, tag: 'MotionPhotoVideo', keep: items.slice(0, at) }
  }
  if (on(rec['MicroVideo'])) {
    const length = Number(rec['MicroVideoOffset'])
    if (!Number.isInteger(length) || length <= 0 || length >= size) return { ok: false, reason: 'layout' }
    return { ok: true, offset: size - length, length, tag: 'EmbeddedVideo', keep: null }
  }
  return noVideo(rec)
}

function noVideo(rec: Record<string, unknown>): MotionCut {
  // A video exiftool sees but not by the Google XMP: Samsung's trailer and the like.
  if (rec['EmbeddedVideoFile'] !== undefined || rec['MotionPhotoVideo'] !== undefined || rec['MotionPhoto'] !== undefined) {
    return { ok: false, reason: 'unsupported' }
  }
  return { ok: false, reason: 'none' }
}

/** An MP4 / QuickTime file starts with a box of type `ftyp` (bytes 4–7). */
export function looksLikeMp4(head: Uint8Array): boolean {
  return head.length >= 8 && head[4] === 0x66 && head[5] === 0x74 && head[6] === 0x79 && head[7] === 0x70
}

/** A value inside exiftool's structure syntax: `,` `]` `}` `|` and a leading `[` `{` are escaped with `|`. */
function structValue(v: string): string {
  return v.replace(/[,\]}|]/g, '|$&').replace(/^[[{]/, '|$&')
}

/** `-XMP-GContainer:ContainerDirectory=[{Item={…}},…]`: the directory without the video. */
export function containerDirectoryArg(items: readonly ContainerItem[]): string {
  const item = (i: ContainerItem): string =>
    Object.entries(i)
      .filter(([, v]) => v !== undefined && v !== null && v !== '')
      .map(([k, v]) => `${k}=${structValue(String(v))}`)
      .join(',')
  return `-XMP-GContainer:ContainerDirectory=[${items.map((i) => `{Item={${item(i)}}}`).join(',')}]`
}

/**
 * The XMP of the file after the video is cut off: no Motion Photo marks; the directory keeps the
 * other parts (the HDR gain map), or goes if only the main image is left.
 */
export function motionXmpArgs(keep: readonly ContainerItem[] | null): string[] {
  const marks = [
    'MotionPhoto',
    'MotionPhotoVersion',
    'MotionPhotoPresentationTimestampUs',
    'MicroVideo',
    'MicroVideoVersion',
    'MicroVideoOffset',
    'MicroVideoPresentationTimestampUs'
  ].map((t) => `-XMP-GCamera:${t}=`)
  const dir = keep && keep.length > 1 ? [containerDirectoryArg(keep)] : ['-XMP-GContainer:ContainerDirectory=']
  return ['-overwrite_original', ...marks, ...dir]
}

/** Why a built-in utility leaves a photo alone (tz.md, § 6.10). */
export type SkipReason = 'raw' | 'video' | 'noVideo'

/** What the skip rules need to know of a photo. */
export interface UtilityTarget {
  raw: boolean
  video: boolean
  /** The live photo kind (tz.md, § 3.3.7): a video inside the file, or an iPhone pair with a MOV. */
  live: 'embedded' | 'pair' | null
}

/**
 * Built-in utilities that change files leave out RAW and video (exiftool cannot clear a video
 * whole); Remove Motion Photo Video takes only photos with a video inside. Remove All takes the
 * photo of an iPhone pair too: the tie to its MOV goes with Apple's maker notes, the photo becomes
 * a plain one (author's decision 2026-12-02; the question says so). Utilities of the settings
 * take every photo, as written.
 */
export function skipReason(ref: UtilityRef, f: UtilityTarget): SkipReason | null {
  if (!('builtin' in ref) || BUILTIN_SPEC[ref.builtin].readOnly || ref.builtin === 'writeClockCorrections') return null
  if (f.raw) return 'raw'
  if (f.video) return 'video'
  if (ref.builtin === 'removeMotionVideo' && f.live !== 'embedded') return 'noVideo'
  return null
}
