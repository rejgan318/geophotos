import type { LatLon, Photo } from './photo'
import type { TrackData, TrackPoint } from './track'
import { MAX_GAP_SECONDS } from './track-match'

/**
 * The clock of a camera (tz.md, § 3.9.8): how far it was from the track, set by dropping a photo
 * with Shift where one really was. Kept in the project for each camera model; the time in the
 * files never changes.
 */

/** Corrections of the project, seconds to add to the shooting time, by camera model ('' — no model). */
export type Clocks = Record<string, number>

/** The camera a correction belongs to: the model written in the photo, '' when none. */
export function cameraKey(p: Pick<Photo, 'camera'>): string {
  return p.camera ?? ''
}

/** Whether a correction can apply: a photo (not a track) whose time is its shooting time (or from its name). */
export function takesClock(p: Pick<Photo, 'track' | 'date' | 'dateSource'>): boolean {
  return !p.track && !!p.date && p.dateSource !== 'file'
}

/** Seconds from the wall time `b` to `a` ("YYYY-MM-DD HH:MM:SS"); null — not such a time. */
export function wallDiff(a: string, b: string): number | null {
  const ms = (w: string): number | null => {
    const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(w)
    return m ? Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) : null
  }
  const x = ms(a)
  const y = ms(b)
  return x === null || y === null ? null : Math.round((x - y) / 1000)
}

/** "YYYY-MM-DD HH:MM:SS" moved by whole seconds. */
export function shiftWall(wall: string, seconds: number): string {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)$/.exec(wall)
  if (!m || !seconds) return wall
  const d = new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +m[6]!) + seconds * 1000)
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`
}

/**
 * The photo with the correction of its camera: its time moved from the time in its file (the
 * correction it had is taken off first), `clock` = the correction; none — back to the file's time.
 */
export function withClock<T extends Photo>(p: T, clocks: Clocks): T {
  if (!takesClock(p)) return p
  const had = p.clock ?? 0
  const now = clocks[cameraKey(p)] ?? 0
  if (had === now) return p
  const base = shiftWall(p.date!, -had)
  const { clock: _old, ...rest } = p
  return { ...rest, date: shiftWall(base, now), ...(now ? { clock: now } : {}) } as T
}

/**
 * The instant of the track at the point of it nearest to `at` (a Shift drop onto its line):
 * between two points in proportion to the distance along them; null — the track has no times.
 */
export function instantAt(track: TrackData, at: LatLon, maxGap = MAX_GAP_SECONDS): number | null {
  // Metres on a plane around the point: enough for the few pixels of a drop.
  const kx = Math.cos((at.lat * Math.PI) / 180) * 111320
  const ky = 110540
  const xy = (p: LatLon): [number, number] => [(p.lon - at.lon) * kx, (p.lat - at.lat) * ky]
  let best: { d: number; t: number } | null = null
  for (const seg of track.segments) {
    const pts = seg.filter((p): p is TrackPoint & { t: number } => p.t !== null)
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]!
      const [ax, ay] = xy(a)
      const consider = (d: number, t: number): void => {
        if (!best || d < best.d) best = { d, t }
      }
      consider(Math.hypot(ax, ay), a.t)
      const b = pts[i + 1]
      // A pause of the recording is no line to stand on.
      if (!b || (b.t - a.t) / 1000 > maxGap) continue
      const [bx, by] = xy(b)
      const dx = bx - ax
      const dy = by - ay
      const len = dx * dx + dy * dy
      if (!len) continue
      const k = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len))
      consider(Math.hypot(ax + dx * k, ay + dy * k), a.t + (b.t - a.t) * k)
    }
  }
  return best ? Math.round((best as { t: number }).t) : null
}

/** "+1:03", "−0:12:30" — the correction next to the time in the status bar (§ 3.9.8). */
export function clockText(seconds: number): string {
  const sign = seconds < 0 ? '−' : '+'
  const s = Math.abs(Math.round(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const two = (n: number): string => String(n).padStart(2, '0')
  return `${sign}${h}:${two(m)}${sec ? `:${two(sec)}` : ''}`
}
