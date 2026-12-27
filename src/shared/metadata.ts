import { bearing, fieldOfView } from './aim'
import { dateFromName, videoDate } from './dates'
import { ADDRESS_FIELDS, oneLine, type Address, type CoordSource, type DateSource, type LatLon, type Photo } from './photo'

/** One file's record from `exiftool -j -n -G0`: keys like "EXIF:GPSLatitude". */
export type ExifRecord = Record<string, unknown>

/** Value of a tag regardless of group: tag("GPSLatitude") matches "EXIF:GPSLatitude". */
export function tagValue(rec: ExifRecord, tag: string, group?: string): unknown {
  if (group) return rec[`${group}:${tag}`]
  if (tag in rec) return rec[tag]
  const suffix = `:${tag}`
  for (const [k, v] of Object.entries(rec)) if (k.endsWith(suffix)) return v
  return undefined
}

/** "2025:06:09 20:40:06[.123][+03:00]" → "2025-06-09 20:40:06" (local wall time as written). */
export function parseExifDate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const m = /^(\d{4})[:-](\d{2})[:-](\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/.exec(value.trim())
  if (!m) return null
  const [, y, mo, d, h, mi, s = '00'] = m
  if (y === '0000' || mo === '00' || d === '00') return null
  return `${y}-${mo}-${d} ${h}:${mi}:${s}`
}

function num(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v))) return Number(v)
  return null
}

function valid(lat: number | null, lon: number | null): LatLon | null {
  if (lat === null || lon === null) return null
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  return { lat, lon }
}

/** EXIF GPS: with -n the values are unsigned and the sign is in the Ref tags. */
export function exifCoords(rec: ExifRecord): LatLon | null {
  const lat = num(tagValue(rec, 'GPSLatitude', 'EXIF'))
  const lon = num(tagValue(rec, 'GPSLongitude', 'EXIF'))
  if (lat === null || lon === null) return null
  const latRef = String(tagValue(rec, 'GPSLatitudeRef', 'EXIF') ?? 'N').toUpperCase()
  const lonRef = String(tagValue(rec, 'GPSLongitudeRef', 'EXIF') ?? 'E').toUpperCase()
  return valid(
    latRef.startsWith('S') ? -Math.abs(lat) : lat,
    lonRef.startsWith('W') ? -Math.abs(lon) : lon
  )
}

/** XMP GPS (embedded or sidecar): with -n the values are signed decimal degrees. */
export function xmpCoords(rec: ExifRecord): LatLon | null {
  return valid(num(tagValue(rec, 'GPSLatitude', 'XMP')), num(tagValue(rec, 'GPSLongitude', 'XMP')))
}

/**
 * QuickTime GPSCoordinates of a video (tz.md, § 3.3.6), as phones write them: with -n
 * "40.6252 -73.2877" or "40.6252 -73.2877 12.3" (signed degrees, altitude in metres).
 */
function quickTimeGps(rec: ExifRecord): { coords: LatLon; altitude: number | null } | null {
  const v = tagValue(rec, 'GPSCoordinates', 'QuickTime')
  if (typeof v !== 'string') return null
  const parts = v.trim().split(/[\s,]+/).map(Number)
  if (parts.length < 2 || parts.some((n) => !Number.isFinite(n))) return null
  const coords = valid(parts[0]!, parts[1]!)
  if (!coords || (coords.lat === 0 && coords.lon === 0)) return null
  return { coords, altitude: parts.length > 2 ? parts[2]! : null }
}

export function quickTimeCoords(rec: ExifRecord): LatLon | null {
  return quickTimeGps(rec)?.coords ?? null
}

/** The first point of a GPS track found by reading a video deeper (§ 3.3.6). */
export interface TrackPoint {
  coords: LatLon
  altitude: number | null
}

/**
 * The first point of a track from `exiftool -ee -n -G3` (embedded documents "Doc1", "Doc2"…,
 * signed degrees); null if there is none.
 */
export function firstTrackPoint(rec: ExifRecord): TrackPoint | null {
  const docs = new Set<number>()
  for (const k of Object.keys(rec)) {
    const m = /^Doc(\d+)(?:-\d+)?:GPSLatitude$/.exec(k)
    if (m) docs.add(Number(m[1]))
  }
  for (const n of [...docs].sort((a, b) => a - b)) {
    const lat = num(rec[`Doc${n}:GPSLatitude`])
    const lon = num(rec[`Doc${n}:GPSLongitude`])
    const latRef = String(rec[`Doc${n}:GPSLatitudeRef`] ?? 'N').toUpperCase()
    const lonRef = String(rec[`Doc${n}:GPSLongitudeRef`] ?? 'E').toUpperCase()
    if (lat === null || lon === null) continue
    const coords = valid(latRef.startsWith('S') ? -Math.abs(lat) : lat, lonRef.startsWith('W') ? -Math.abs(lon) : lon)
    if (!coords || (coords.lat === 0 && coords.lon === 0)) continue
    return { coords, altitude: num(rec[`Doc${n}:GPSAltitude`]) }
  }
  return null
}

/** Altitude in one group: with -n the value is unsigned, Ref 1 means below sea level. */
function altitudeIn(rec: ExifRecord, group: 'EXIF' | 'XMP'): number | null {
  const v = num(tagValue(rec, 'GPSAltitude', group))
  if (v === null) return null
  return Number(tagValue(rec, 'GPSAltitudeRef', group)) === 1 ? -Math.abs(v) : v
}

/**
 * Altitude by the same priority as the coordinates (tz.md, §§ 3.7, 5.6): sidecar, XMP,
 * QuickTime (videos), EXIF, then the first point of a track.
 */
export function pickAltitude(rec: ExifRecord, sidecar: ExifRecord | undefined, track?: TrackPoint | null): number | null {
  return (
    (sidecar ? altitudeIn(sidecar, 'XMP') : null) ??
    altitudeIn(rec, 'XMP') ??
    quickTimeGps(rec)?.altitude ??
    altitudeIn(rec, 'EXIF') ??
    track?.altitude ??
    null
  )
}

/**
 * Coordinates by priority: sidecar XMP, then embedded XMP, then the QuickTime metadata of a video,
 * then EXIF (tz.md, §§ 3.7, 3.3.6); a video's track only when there is nothing else.
 */
export function pickCoords(
  rec: ExifRecord,
  sidecar: ExifRecord | undefined,
  track?: TrackPoint | null
): { coords: LatLon | null; source: CoordSource | null } {
  const candidates: [CoordSource, LatLon | null][] = [
    ['sidecar', sidecar ? xmpCoords(sidecar) : null],
    ['xmp', xmpCoords(rec)],
    ['quicktime', quickTimeCoords(rec)],
    ['exif', exifCoords(rec)],
    ['track', track?.coords ?? null]
  ]
  for (const [source, coords] of candidates) if (coords) return { coords, source }
  return { coords: null, source: null }
}

/**
 * Tags of the place names (tz.md, § 5.5): XMP as Lightroom writes it, and the older IPTC.
 * With -G0 they come back as "XMP:City", "IPTC:City"…
 */
export const ADDRESS_TAGS = {
  xmp: {
    country: 'XMP-photoshop:Country',
    countryCode: 'XMP-iptcCore:CountryCode',
    state: 'XMP-photoshop:State',
    city: 'XMP-photoshop:City',
    location: 'XMP-iptcCore:Location'
  },
  iptc: {
    country: 'IPTC:Country-PrimaryLocationName',
    countryCode: 'IPTC:Country-PrimaryLocationCode',
    state: 'IPTC:Province-State',
    city: 'IPTC:City',
    location: 'IPTC:Sub-location'
  }
} as const satisfies Record<string, Record<keyof Address, string>>

/** Tag arguments for reading the address. */
export const ADDRESS_READ_ARGS = [...Object.values(ADDRESS_TAGS.xmp), ...Object.values(ADDRESS_TAGS.iptc)].map((t) => `-${t}`)

/** The address in one group of a record; null if none of its fields is there. */
function addressIn(rec: ExifRecord, kind: 'xmp' | 'iptc'): Address | null {
  const group = kind === 'xmp' ? 'XMP' : 'IPTC'
  const a = {} as Address
  let any = false
  for (const f of ADDRESS_FIELDS) {
    const tag = ADDRESS_TAGS[kind][f].split(':')[1]!
    const v = tagValue(rec, tag, group)
    a[f] = v === undefined || v === null ? '' : oneLine(String(v))
    if (a[f]) any = true
  }
  if (a.countryCode) a.countryCode = a.countryCode.toUpperCase()
  return any ? a : null
}

/** The address by the same priority as the coordinates (§ 3.7): sidecar, embedded XMP, IPTC. */
export function pickAddress(rec: ExifRecord, sidecar: ExifRecord | undefined): Address | null {
  return (sidecar ? addressIn(sidecar, 'xmp') : null) ?? addressIn(rec, 'xmp') ?? addressIn(rec, 'iptc')
}

/**
 * Shooting time (tz.md, § 4.2): a photo's time in the same order as its coordinates (§ 3.7) — the
 * XMP sidecar, the embedded XMP, EXIF (a sidecar is made on purpose: what it says overrides what is
 * inside a RAW file; the clock corrections are written there, § 6.10); a video's time by the rules
 * of `videoDate`; then a date in the file name; then the file modification time.
 */
export function pickDate(
  rec: ExifRecord,
  name = '',
  video?: { coords: LatLon | null },
  sidecar?: ExifRecord
): { date: string | null; source: DateSource } {
  const shot = video
    ? videoDate(rec, video.coords)
    : (sidecar ? parseExifDate(tagValue(sidecar, 'DateTimeOriginal', 'XMP')) : null) ??
      parseExifDate(tagValue(rec, 'DateTimeOriginal', 'XMP')) ??
      parseExifDate(tagValue(rec, 'DateTimeOriginal', 'EXIF'))
  if (shot) return { date: shot, source: 'shot' }
  const named = dateFromName(name)
  if (named) return { date: named, source: 'name' }
  return { date: parseExifDate(tagValue(rec, 'FileModifyDate', 'File')), source: 'file' }
}

/**
 * Digits after the second of the shooting time `pickDate` takes from a photo ("89" of 15:35:10.89);
 * undefined — not known. They keep the order of a burst (tz.md, § 6.10): XMP has them in the time
 * itself, EXIF — in SubSecTimeOriginal, which also serves an XMP time of the same second without them.
 */
export function pickSubSec(rec: ExifRecord, sidecar?: ExifRecord): string | undefined {
  const exif = parseExifDate(tagValue(rec, 'DateTimeOriginal', 'EXIF'))
  const sub = /^\d+$/.exec(String(tagValue(rec, 'SubSecTimeOriginal', 'EXIF') ?? '').trim())?.[0]
  for (const r of [sidecar, rec]) {
    const v = r ? tagValue(r, 'DateTimeOriginal', 'XMP') : undefined
    const wall = parseExifDate(v)
    if (wall) return /:\d\d\.(\d+)/.exec(String(v))?.[1] ?? (wall === exif ? sub : undefined)
  }
  return exif ? sub : undefined
}

/**
 * Whether Lightroom marked the photo Rejected (the X flag, `xmpDM:pick` = -1; tz.md, § 3.2.1): the
 * first of the records with a flag decides — a sidecar comes before the file, as for the coordinates.
 */
export function isRejected(...records: readonly (ExifRecord | undefined)[]): boolean {
  for (const r of records) {
    const pick = r ? num(tagValue(r, 'Pick', 'XMP')) : null
    if (pick !== null) return pick === -1
  }
  return false
}

/** Read error: reported by exiftool, or the file is not what its name says (e.g. text with .jpg). */
export function readError(rec: ExifRecord, video = false): string | undefined {
  const e = tagValue(rec, 'Error', 'ExifTool') ?? rec['Error']
  if (typeof e === 'string' && e) return e
  const mime = tagValue(rec, 'MIMEType', 'File')
  const kind = video ? 'video/' : 'image/'
  if (typeof mime === 'string' && !mime.startsWith(kind)) {
    return `Not ${video ? 'a video' : 'an image'} (file type: ${String(tagValue(rec, 'FileType', 'File') ?? mime)})`
  }
  return undefined
}

/** Length of a video, seconds (QuickTime, or exiftool's estimate for AVI and MPEG). */
export function videoDuration(rec: ExifRecord): number | null {
  const d = num(tagValue(rec, 'Duration', 'QuickTime')) ?? num(tagValue(rec, 'Duration'))
  return d !== null && d >= 0 ? d : null
}

/** Whether a video has a sound track (tz.md, § 4.14). */
export function videoHasSound(rec: ExifRecord): boolean {
  return (num(tagValue(rec, 'AudioChannels')) ?? 0) > 0
}

/** Where the camera looked, degrees 0–360 from north (EXIF, then XMP); null — not written or not a number. */
export function pickDirection(rec: ExifRecord, sidecar?: ExifRecord): number | null {
  // The sidecar first, as for the coordinates (tz.md, § 3.7).
  for (const [r, group] of [[sidecar, 'XMP'], [rec, 'EXIF'], [rec, 'XMP']] as const) {
    if (!r) continue
    const v = num(tagValue(r, 'GPSImgDirection', group))
    if (v !== null && v >= 0 && v <= 360) return v % 360
  }
  return null
}

/**
 * The point of what was shot (tz.md, § 4.21): GPSDestLatitude/Longitude — the sidecar, then EXIF
 * (unsigned, the sign in the Ref tags), then the embedded XMP (signed). Null — none.
 */
export function pickTarget(rec: ExifRecord, sidecar?: ExifRecord): LatLon | null {
  const xmp = (r: ExifRecord): LatLon | null => valid(num(tagValue(r, 'GPSDestLatitude', 'XMP')), num(tagValue(r, 'GPSDestLongitude', 'XMP')))
  const exif = (): LatLon | null => {
    const lat = num(tagValue(rec, 'GPSDestLatitude', 'EXIF'))
    const lon = num(tagValue(rec, 'GPSDestLongitude', 'EXIF'))
    if (lat === null || lon === null) return null
    const latRef = String(tagValue(rec, 'GPSDestLatitudeRef', 'EXIF') ?? 'N').toUpperCase()
    const lonRef = String(tagValue(rec, 'GPSDestLongitudeRef', 'EXIF') ?? 'E').toUpperCase()
    return valid(latRef.startsWith('S') ? -Math.abs(lat) : lat, lonRef.startsWith('W') ? -Math.abs(lon) : lon)
  }
  return (sidecar ? xmp(sidecar) : null) ?? exif() ?? xmp(rec)
}

/**
 * The direction and the point of what was shot together (tz.md, §§ 4.20, 4.21): a point without a
 * direction gives the direction to it from the photo; a point at the photo itself means nothing.
 */
export function pickAim(rec: ExifRecord, sidecar: ExifRecord | undefined, coords: LatLon | null): { direction?: number; target?: LatLon } {
  const direction = pickDirection(rec, sidecar)
  const target = pickTarget(rec, sidecar)
  if (target && coords && (Math.abs(target.lat - coords.lat) > 1e-7 || Math.abs(target.lon - coords.lon) > 1e-7)) {
    return { direction: direction ?? Math.round(bearing(coords, target) * 100) / 100, target }
  }
  return direction !== null ? { direction } : {}
}

/**
 * The horizontal field of view of a photo (tz.md, § 4.20): by the 35 mm equivalent focal length
 * (written by phones and many cameras), else the focal length times exiftool's crop factor; the
 * frame as shown (orientation 5–8 turns it). Null — unknown.
 */
export function pickFov(rec: ExifRecord): number | null {
  const focal = num(tagValue(rec, 'FocalLength', 'EXIF'))
  const scale = num(tagValue(rec, 'ScaleFactor35efl', 'Composite'))
  const f35 = num(tagValue(rec, 'FocalLengthIn35mmFormat', 'EXIF')) || (focal && scale ? focal * scale : null)
  let w = num(tagValue(rec, 'ImageWidth', 'File')) ?? num(tagValue(rec, 'ExifImageWidth', 'EXIF'))
  let h = num(tagValue(rec, 'ImageHeight', 'File')) ?? num(tagValue(rec, 'ExifImageHeight', 'EXIF'))
  const o = num(tagValue(rec, 'Orientation', 'EXIF'))
  if (o !== null && o >= 5 && o <= 8) [w, h] = [h, w]
  return fieldOfView(f35 || null, w, h)
}

/**
 * The camera or phone of the photo view (tz.md, 0.36.0): the model as written — it already names
 * the camera ("iPhone 14 Pro Max", "Canon EOS 5D Mark II"); the maker is not added. Null — none.
 */
export function cameraModel(rec: ExifRecord): string | null {
  const v = tagValue(rec, 'Model')
  const s = typeof v === 'string' ? v : typeof v === 'number' ? String(v) : ''
  const model = s.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim()
  return model || null
}

/** Builds a photo from its exiftool record (`id` is assigned after sorting). */
export function toPhoto(
  name: string,
  path: string,
  rec: ExifRecord | undefined,
  sidecar: ExifRecord | undefined,
  opts: { video?: boolean; track?: TrackPoint | null } = {}
): Omit<Photo, 'id'> {
  const video = opts.video ? { video: { duration: rec ? videoDuration(rec) : null, ...(rec && videoHasSound(rec) ? { sound: true as const } : {}) } } : {}
  if (!rec) {
    const named = dateFromName(name)
    return {
      name, path, date: named, dateSource: named ? 'name' : 'file', coords: null, coordSource: null, address: null, altitude: null,
      modified: false,
      error: 'no metadata',
      ...video
    }
  }
  const { coords, source: coordSource } = pickCoords(rec, sidecar, opts.track)
  const { date, source: dateSource } = pickDate(rec, name, opts.video ? { coords } : undefined, sidecar)
  const error = readError(rec, opts.video)
  const address = pickAddress(rec, sidecar)
  const altitude = pickAltitude(rec, sidecar, opts.track)
  const size = num(tagValue(rec, 'FileSize', 'File'))
  // The offset belongs to the EXIF shooting time: only when that is the date used.
  const off = tagValue(rec, 'OffsetTimeOriginal', 'EXIF')
  const offset = dateSource === 'shot' && typeof off === 'string' && /^[+-]\d\d:\d\d$/.test(off.trim()) ? off.trim() : null
  const aim = pickAim(rec, sidecar, coords)
  const fov = opts.video ? null : pickFov(rec)
  const camera = cameraModel(rec)
  return {
    name, path, date, dateSource, coords, coordSource, address, altitude, modified: false,
    ...aim,
    ...(fov !== null ? { fov } : {}),
    ...(camera ? { camera } : {}),
    ...(error ? { error } : {}),
    ...(size !== null ? { size } : {}),
    ...(offset ? { offset } : {}),
    ...video
  }
}

/** Order of the strip: by date (shooting or file), then by name; photos without date go last. */
export function comparePhotos(a: Omit<Photo, 'id'>, b: Omit<Photo, 'id'>): number {
  if (a.date !== b.date) {
    if (a.date === null) return 1
    if (b.date === null) return -1
    return a.date < b.date ? -1 : 1
  }
  return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
}

/** Which embedded preview to extract: the first one present (biggest first for RAW). */
/**
 * The largest embedded image of a RAW or DNG file, for zooming in the photo view (tz.md, § 4.14.1
 * «Увеличение в просмотре фото»): by the byte counts exiftool gives for them; without counts —
 * the preview of the photo view.
 */
export function largestPreviewTag(rec: ExifRecord | undefined): string | null {
  if (!rec) return null
  let best: string | null = null
  let bestBytes = -1
  for (const tag of ['JpgFromRaw', 'PreviewImage', 'OtherImage']) {
    const v = tagValue(rec, tag)
    if (v === undefined) continue
    const bytes = Number(/(\d+) bytes/.exec(String(v))?.[1] ?? 0)
    if (bytes > bestBytes) {
      best = tag
      bestBytes = bytes
    }
  }
  return bestBytes > 0 ? best : embeddedPreviewTag(rec)
}

export function embeddedPreviewTag(rec: ExifRecord | undefined): string | null {
  if (!rec) return null
  for (const tag of ['PreviewImage', 'JpgFromRaw', 'OtherImage', 'ThumbnailImage']) {
    if (tagValue(rec, tag) !== undefined) return tag
  }
  return null
}
