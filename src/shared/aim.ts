import type { LatLon } from './photo'
import { distance } from './track'

/**
 * Where a photo was aimed (tz.md, §§ 4.20, 4.21): the shooting direction, the point of what was
 * shot (GPSDest…), the field of view by the focal length.
 */

const R = 6371008.8
const rad = Math.PI / 180

/** Bearing from `a` to `b`, degrees 0–360 clockwise from true north. */
export function bearing(a: LatLon, b: LatLon): number {
  const f1 = a.lat * rad
  const f2 = b.lat * rad
  const dl = (b.lon - a.lon) * rad
  const y = Math.sin(dl) * Math.cos(f2)
  const x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl)
  return ((Math.atan2(y, x) / rad) % 360 + 360) % 360
}

/** The point `meters` away from `a` in the direction `deg` (clockwise from true north). */
export function destination(a: LatLon, deg: number, meters: number): LatLon {
  const d = meters / R
  const t = deg * rad
  const f1 = a.lat * rad
  const l1 = a.lon * rad
  const f2 = Math.asin(Math.sin(f1) * Math.cos(d) + Math.cos(f1) * Math.sin(d) * Math.cos(t))
  const l2 = l1 + Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(f1), Math.cos(d) - Math.sin(f1) * Math.sin(f2))
  return { lat: f2 / rad, lon: ((((l2 / rad + 180) % 360) + 360) % 360) - 180 }
}

/** Direction as files keep it: hundredths of a degree, 0 ≤ d < 360. */
export function roundDirection(d: number): number {
  const r = Math.round((((d % 360) + 360) % 360) * 100) / 100
  return r >= 360 ? 0 : r
}

/** The sector of a photo without a known field of view (tz.md, § 4.20). */
export const DEFAULT_FOV = 50

/** Length of the sector of a photo with a direction and no point of what was shot (§ 4.20), m. */
export const DEFAULT_AIM_METERS = 100

/** Diagonal of the 35 mm frame (36 × 24), mm: what the 35 mm equivalent focal length is defined by. */
const FRAME_DIAGONAL = Math.hypot(36, 24)

/**
 * The horizontal field of view, degrees (tz.md, § 4.20): the 35 mm equivalent focal length gives the
 * angle across the diagonal; the width of the photo as shown (`width` × `height`, already turned by
 * its orientation) takes its part of it. So a 4:3 phone photo and an upright frame come out right.
 * Null when it cannot be known.
 */
export function fieldOfView(focal35: number | null, width: number | null, height: number | null): number | null {
  if (focal35 === null || !(focal35 > 0) || width === null || height === null || !(width > 0) || !(height > 0)) return null
  const across = (FRAME_DIAGONAL * width) / Math.hypot(width, height)
  const fov = (2 * Math.atan(across / (2 * focal35))) / rad
  return Math.min(179, Math.max(0.1, Math.round(fov * 100) / 100))
}

/**
 * A move of a photo this short only corrects the place (tz.md, § 4.21): its direction stays. With
 * the point of what was shot, a move up to half the distance to it keeps that point (and the
 * direction turns to it from the new place), but never less than this.
 */
export const AIM_KEEP_METERS = 30

/**
 * What becomes of the aim of a photo moved from `from` to `to` (§ 4.21): kept (the direction
 * turned to the point of what was shot, if there is one) or null — removed.
 */
export function keepAim(
  from: LatLon,
  to: LatLon,
  direction: number,
  target: LatLon | undefined
): { direction: number; target?: LatLon } | null {
  const moved = distance(from, to)
  if (!target) return moved <= AIM_KEEP_METERS ? { direction } : null
  if (moved > Math.max(AIM_KEEP_METERS, distance(from, target) / 2)) return null
  // On the point itself it cannot point anywhere: the old direction stays.
  return { direction: distance(to, target) < 0.5 ? direction : roundDirection(bearing(to, target)), target }
}
