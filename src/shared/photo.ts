import type { StripFilter } from './ipc'
import type { TrackInfo } from './track'

export interface LatLon {
  lat: number
  lon: number
}

/**
 * Place names of a photo, the fields Lightroom shows (tz.md, § 5.5); a field nobody knows is ''.
 */
export interface Address {
  country: string
  /** ISO 3166 code, upper case ("UA"). */
  countryCode: string
  state: string
  city: string
  /** Street with the house number. */
  location: string
}

export const ADDRESS_FIELDS = ['country', 'countryCode', 'state', 'city', 'location'] as const

/**
 * A place name on one line: line breaks, tabs and control characters become spaces. A name with
 * a line break could not be written safely (see `ExifTool.run`), and is never meant to have one.
 */
export function oneLine(s: string): string {
  // eslint-disable-next-line no-control-regex
  return s.replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').trim()
}

export function sameAddress(a: Address | null, b: Address | null): boolean {
  if (!a || !b) return a === b
  return ADDRESS_FIELDS.every((f) => a[f] === b[f])
}

/** "Street 1, City, State, Country": the known parts, from the most exact one. */
export function addressText(a: Address): string {
  return [a.location, a.city, a.state, a.country].filter((s) => s).join(', ')
}

/** What the files of a photo hold: what "modified" is compared with (tz.md, § 4.3). */
export interface FileMeta {
  coords: LatLon | null
  address: Address | null
  altitude: number | null
  /** Where the camera looked (tz.md, §§ 4.20, 4.21); absent — none. */
  direction?: number
  /** The point of what was shot (GPSDest…, tz.md, § 4.21); absent — none. Only with a direction. */
  target?: LatLon
}

/** Directions are the same to a hundredth of a degree (what files keep). */
export function sameDirection(a: number | undefined, b: number | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return Math.abs(a - b) < 0.005
}

/** Points of what was shot are the same (tz.md, § 4.21): to 7 decimals, as coordinates. */
export function sameTarget(a: LatLon | undefined, b: LatLon | undefined): boolean {
  if (a === undefined || b === undefined) return a === b
  return sameCoords(a, b)
}

/** Altitudes are the same to a centimetre: more is noise of the number format. */
export function sameAltitude(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return a === b
  return Math.abs(a - b) < 0.005
}

/** "290 m" (whole metres: the elevation data are about that exact, tz.md, § 5.6). */
export function altitudeText(a: number): string {
  return `${Math.round(a)} m`
}

/** Where the shown coordinates were read from (tz.md, § 3.7). */
export type CoordSource = 'sidecar' | 'xmp' | 'quicktime' | 'exif' | 'track'

export interface Photo {
  /** Index in the folder's photo list; stable while the folder is open. */
  id: number
  name: string
  path: string
  /** Local wall time "YYYY-MM-DD HH:MM:SS"; null if neither shooting nor file date is known. */
  date: string | null
  /**
   * `shot` — date of shooting; `name` — taken from the file name; `file` — file modification time
   * used instead (§ 4.2).
   */
  dateSource: DateSource
  coords: LatLon | null
  coordSource: CoordSource | null
  /** Place names (tz.md, § 5.5); null — none. Removed together with changed coordinates. */
  address: Address | null
  /** Altitude above sea level, metres (tz.md, § 5.6); null — none. Removed with changed coordinates. */
  altitude: number | null
  /** Coordinates or address changed in the program and not saved yet (tz.md, § 4.3). */
  modified: boolean
  /** Read error reported by exiftool (broken file etc.). */
  error?: string
  /** Size of the file, bytes (status bar, tz.md, § 4.13); absent if unknown. */
  size?: number
  /**
   * A live photo (tz.md, § 3.3.7): a short video inside the file (Motion Photo) or next to it
   * (iPhone Live Photo, the MOV of the pair). Absent for others.
   */
  live?: true
  /**
   * Offset of the time zone the photo was taken in, "+03:00" (phones write it, EXIF OffsetTimeOriginal):
   * with it the shooting time is an exact instant (place on a track, tz.md, § 3.9.7). Absent if unknown.
   */
  offset?: string
  /**
   * Where the camera looked, degrees clockwise from true north (GPSImgDirection, phones write it;
   * tz.md, § 4.20): shown as a sector at the marker of the current photo; set by Alt+drag on the
   * map (§ 4.21). Absent if unknown.
   */
  direction?: number
  /**
   * The point of what was shot (EXIF GPSDestLatitude/Longitude, tz.md, § 4.21): the sector reaches it.
   * Only with a direction; absent — none.
   */
  target?: LatLon
  /** The horizontal field of view by the focal length, degrees (tz.md, § 4.20); absent — unknown. */
  fov?: number
  /**
   * The correction of the camera's clock applied to `date`, seconds (tz.md, § 3.9.8): `date` is the
   * time in the file moved by it. Absent — none.
   */
  clock?: number
  /** Model of the camera or phone, as written in the file (photo view, tz.md, 0.36.0). Absent if not written. */
  camera?: string
  /** A video (tz.md, § 3.3.6): its length in seconds, null if unknown; `sound` — the file has it. Absent for photos. */
  video?: { duration: number | null; sound?: true }
  /**
   * A track (tz.md, § 3.9): an item of the strip that is not a photo — no coordinates of its own,
   * never edited or saved, not counted or filtered. Absent for photos and videos.
   */
  track?: TrackInfo
}

/** Whether an item of the strip is a track (tz.md, § 3.9.3). */
export function isTrack(p: { track?: TrackInfo }): boolean {
  return p.track !== undefined
}

export type DateSource = 'shot' | 'name' | 'file'

/**
 * Size of a file for the status bar (tz.md, § 4.13): one decimal under 10 units ("6.4", "86",
 * "1.2"), with the unit key of the locale files. Bytes are 1024-based, as Explorer shows them.
 */
export function fileSizeParts(bytes: number): { value: number; digits: number; unit: 'size.b' | 'size.kb' | 'size.mb' | 'size.gb' } {
  const units = ['size.b', 'size.kb', 'size.mb', 'size.gb'] as const
  let v = Math.max(0, bytes)
  let i = 0
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  const digits = i > 0 && v < 10 ? 1 : 0
  return { value: Number(v.toFixed(digits)), digits, unit: units[i]! }
}

/**
 * Length of a video (tz.md, § 4.13): the part of a second is dropped, as players and Explorer do —
 * the player of the photo view shows its own next to it.
 */
export function videoLengthText(seconds: number): string {
  return durationText(Math.floor(seconds))
}

/** "0:47", "1:02:03", to the nearest second. */
export function durationText(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

export function sameCoords(a: LatLon | null, b: LatLon | null): boolean {
  if (!a || !b) return a === b
  return a.lat === b.lat && a.lon === b.lon
}

export interface FolderData {
  /** The folder the title names (tz.md, § 4.13); '' — nothing open. */
  folder: string
  photos: Photo[]
  /** Generation of the opened folder; part of thumbnail URLs so old ones are not reused. */
  generation: number
  /** Photo to select right after opening (the chosen or dropped photo), or null. */
  selected: number | null
  /**
   * Set only when the folder of the last run is opened at start (tz.md, § 7.1): the strip
   * scroll comes back, and the map stays where it was instead of showing all photos.
   */
  restored?: { scroll: number }
  /**
   * File → Refresh (tz.md, § 3.8): the selected photos (`selected` is the current one) and the
   * strip filter stay as they were.
   */
  keep?: { ids: number[]; filter: StripFilter }
  /**
   * Files were added (tz.md, § 3.1): the map shows these photos (those with coordinates) and
   * nothing else moves; with `keep`, they are the selection.
   */
  show?: number[]
}

export function formatCoords(c: LatLon): string {
  return `${c.lat.toFixed(6)}, ${c.lon.toFixed(6)}`
}
