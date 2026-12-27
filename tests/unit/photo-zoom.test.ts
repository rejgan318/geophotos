import { describe, expect, it } from 'vitest'
import { clampZoom, doubleClickWidth, fitWidth, maxWidth, zoomAt } from '@shared/photo-zoom'
import { largestPreviewTag } from '@shared/metadata'

const view = { w: 1000, h: 600 }

describe('photo view zoom (tz.md, § 4.14.1)', () => {
  it('fits a photo whole, never enlarging it', () => {
    expect(fitWidth({ w: 2560, h: 1707 }, view)).toBeCloseTo(600 * (2560 / 1707))
    expect(fitWidth({ w: 1707, h: 2560 }, view)).toBeCloseTo((600 * 1707) / 2560)
    expect(fitWidth({ w: 3000, h: 1000 }, view)).toBe(1000)
    // Smaller than the view: its own size, as before the zoom.
    expect(fitWidth({ w: 400, h: 300 }, view)).toBe(400)
    expect(fitWidth({ w: 0, h: 0 }, view)).toBe(0)
  })

  it('keeps the point under the cursor in place', () => {
    const aspect = 0.5
    const z = zoomAt({ w: 1000, x: 0, y: 0 }, 2000, { x: 200, y: 100 }, 1000, 8000, aspect, view)
    // The image point at (200, 100) from the centre was 200 / 1000 of the width right of the image
    // centre; at twice the width it is 400 px right of it — the centre moves 200 px left.
    expect(z).toEqual({ w: 2000, x: -200, y: -100 })
  })

  it('stays within fitted … the limit', () => {
    const z = zoomAt({ w: 1000, x: 0, y: 0 }, 50, { x: 0, y: 0 }, 1000, 8000, 0.5, view)
    expect(z.w).toBe(1000)
    expect(zoomAt({ w: 1000, x: 0, y: 0 }, 99999, { x: 0, y: 0 }, 1000, 8000, 0.5, view).w).toBe(8000)
    expect(maxWidth(1000, 3000)).toBe(12000)
    // A tiny photo: the limit is never below fitted.
    expect(maxWidth(400, 50)).toBe(400)
  })

  it('leaves no gap at the edges of a zoomed photo; a side that fits stays inside the view', () => {
    // 2000 × 1000 in a 1000 × 600 view: x within ±500, y within ±200.
    expect(clampZoom({ w: 2000, x: 900, y: -900 }, 0.5, view)).toEqual({ w: 2000, x: 500, y: -200 })
    // 1100 × 550: wider than the view, lower than it — within the view vertically (±25).
    expect(clampZoom({ w: 1100, x: 10, y: 40 }, 0.5, view)).toEqual({ w: 1100, x: 10, y: 25 })
  })

  it('double click: to 100 %, a small photo twice as large', () => {
    expect(doubleClickWidth(900, 4000)).toBe(4000)
    expect(doubleClickWidth(400, 400)).toBe(800)
    expect(doubleClickWidth(400, 266)).toBe(800)
  })
})

describe('largest embedded image of a RAW file', () => {
  it('by the byte counts', () => {
    expect(
      largestPreviewTag({
        'EXIF:PreviewImage': '(Binary data 300000 bytes, use -b option to extract)',
        'EXIF:JpgFromRaw': '(Binary data 4500000 bytes, use -b option to extract)'
      })
    ).toBe('JpgFromRaw')
    expect(largestPreviewTag({ 'EXIF:PreviewImage': '(Binary data 2400000 bytes, use -b option to extract)' })).toBe('PreviewImage')
  })

  it('without counts — the preview of the photo view', () => {
    expect(largestPreviewTag({ 'EXIF:PreviewImage': '(Binary data)', 'EXIF:ThumbnailImage': '(Binary data)' })).toBe('PreviewImage')
    expect(largestPreviewTag({})).toBeNull()
  })
})
