/**
 * Zoom and pan of the photo view (tz.md, § 4.14.1 «Увеличение в просмотре фото»): the geometry
 * alone, without the DOM. Sizes are CSS pixels; a position is relative to the centre of the view.
 */

export interface Size {
  w: number
  h: number
}

export interface Point {
  x: number
  y: number
}

/** The displayed width of the image and the offset of its centre from the centre of the view. */
export interface Zoom {
  w: number
  x: number
  y: number
}

/** The zoom limit: 400 % of the photo's own pixels. */
export const MAX_ZOOM = 4

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v))

/**
 * The width of the image fitted whole into the view; not enlarged beyond its own size, as the
 * photo view has always shown it (§ 4.14). 0 — nothing to fit yet.
 */
export function fitWidth(image: Size, view: Size): number {
  if (image.w <= 0 || image.h <= 0 || view.w <= 0 || view.h <= 0) return 0
  return Math.min(image.w, view.w, (view.h * image.w) / image.h)
}

/**
 * Keeps the image over the view: a side larger than the view may not leave a gap at its edge,
 * a side that fits stays inside the view (not forced to the middle: the point under the cursor
 * stays put while the photo grows to the size of the view). `aspect` — height / width of the image.
 */
export function clampZoom(z: Zoom, aspect: number, view: Size): Zoom {
  const mx = Math.abs(z.w - view.w) / 2
  const my = Math.abs(z.w * aspect - view.h) / 2
  return { w: z.w, x: clamp(z.x, -mx, mx), y: clamp(z.y, -my, my) }
}

/**
 * Zooms to the width `w` (kept within `min`…`max`), the point of the image under `at` staying
 * where it is: the wheel at the cursor, the keys at the centre (§ 4.14.1).
 */
export function zoomAt(z: Zoom, w: number, at: Point, min: number, max: number, aspect: number, view: Size): Zoom {
  const nw = clamp(w, min, Math.max(min, max))
  const k = z.w > 0 ? nw / z.w : 1
  return clampZoom({ w: nw, x: at.x - (at.x - z.x) * k, y: at.y - (at.y - z.y) * k }, aspect, view)
}

/**
 * Where a double click on the fitted photo goes: 100 % (a pixel of the photo on a pixel of the
 * screen, width `hundred`); a small photo shown fitted at 100 % or larger already — twice as large.
 */
export function doubleClickWidth(fit: number, hundred: number): number {
  return hundred > fit + 0.5 ? hundred : 2 * fit
}

/** The widest the photo may be shown: 400 % of its own pixels, never less than fitted. */
export function maxWidth(fit: number, hundred: number): number {
  return Math.max(fit, MAX_ZOOM * hundred)
}
