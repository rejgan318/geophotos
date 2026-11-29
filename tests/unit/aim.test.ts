import { describe, expect, it } from 'vitest'
import { AIM_KEEP_METERS, bearing, destination, fieldOfView, keepAim, roundDirection } from '@shared/aim'
import { pickAim, pickFov, pickTarget } from '@shared/metadata'
import { distance } from '@shared/track'

const A = { lat: 48.85, lon: 2.29 }

describe('bearing and destination (tz.md, § 4.21)', () => {
  it('a point 800 m away in a direction gives that direction and distance back', () => {
    for (const d of [0, 45, 90, 180, 271.6, 359]) {
      const p = destination(A, d, 800)
      expect(distance(A, p)).toBeCloseTo(800, 3)
      expect(roundDirection(bearing(A, p))).toBeCloseTo(d === 360 ? 0 : d, 2)
    }
  })

  it('directions are kept in hundredths, 0 ≤ d < 360', () => {
    expect(roundDirection(359.999)).toBe(0)
    expect(roundDirection(-90)).toBe(270)
    expect(roundDirection(12.3456)).toBe(12.35)
  })
})

describe('the field of view by the focal length (tz.md, § 4.20)', () => {
  it('a full-frame lens across a 3:2 frame: 24 mm ≈ 74°, 50 mm ≈ 40°, 400 mm ≈ 5.2°', () => {
    expect(fieldOfView(24, 6000, 4000)).toBeCloseTo(73.74, 1)
    expect(fieldOfView(50, 6000, 4000)).toBeCloseTo(39.6, 1)
    expect(fieldOfView(400, 6000, 4000)).toBeCloseTo(5.15, 1)
  })

  it('an upright frame is narrower; a 4:3 phone photo takes its own part of the diagonal', () => {
    expect(fieldOfView(24, 4000, 6000)).toBeCloseTo(53.13, 1)
    const phone = fieldOfView(24, 4032, 3024)!
    expect(phone).toBeGreaterThan(71)
    expect(phone).toBeLessThan(73.74)
  })

  it('unknown without the focal length or the size', () => {
    expect(fieldOfView(null, 6000, 4000)).toBeNull()
    expect(fieldOfView(0, 6000, 4000)).toBeNull()
    expect(fieldOfView(50, null, 4000)).toBeNull()
  })

  it('from a record: the 35 mm equivalent first, else the focal length times the crop factor; orientation turns the frame', () => {
    // A phone (Xiaomi): real 6.92 mm, written equivalent 24 mm, upright as stored.
    expect(pickFov({ 'EXIF:FocalLength': 6.92, 'EXIF:FocalLengthIn35mmFormat': 24, 'File:ImageWidth': 3072, 'File:ImageHeight': 4096 })).toBeCloseTo(fieldOfView(24, 3072, 4096)!, 5)
    // iPhone: stored landscape, orientation 6 — shown upright.
    expect(pickFov({ 'EXIF:FocalLengthIn35mmFormat': 30, 'EXIF:Orientation': 6, 'File:ImageWidth': 3088, 'File:ImageHeight': 2316 })).toBeCloseTo(fieldOfView(30, 2316, 3088)!, 5)
    // A camera without the equivalent: exiftool's crop factor.
    expect(pickFov({ 'EXIF:FocalLength': 400, 'Composite:ScaleFactor35efl': 1, 'File:ImageWidth': 5616, 'File:ImageHeight': 3744 })).toBeCloseTo(5.15, 1)
    expect(pickFov({ 'EXIF:FocalLength': 400, 'File:ImageWidth': 5616, 'File:ImageHeight': 3744 })).toBeNull()
  })
})

describe('the point of what was shot read from the files (tz.md, § 4.21)', () => {
  it('EXIF is unsigned with the Ref tags, XMP signed; the sidecar first', () => {
    expect(pickTarget({ 'EXIF:GPSDestLatitude': 33.5, 'EXIF:GPSDestLatitudeRef': 'S', 'EXIF:GPSDestLongitude': 70, 'EXIF:GPSDestLongitudeRef': 'W' })).toEqual({ lat: -33.5, lon: -70 })
    expect(pickTarget({ 'XMP:GPSDestLatitude': -1, 'XMP:GPSDestLongitude': 2 })).toEqual({ lat: -1, lon: 2 })
    expect(pickTarget({ 'XMP:GPSDestLatitude': 1, 'XMP:GPSDestLongitude': 2 }, { 'XMP:GPSDestLatitude': 3, 'XMP:GPSDestLongitude': 4 })).toEqual({ lat: 3, lon: 4 })
    expect(pickTarget({})).toBeNull()
  })

  it('a point without a direction gives the direction to it; a point at the photo itself means nothing', () => {
    const t = destination(A, 90, 500)
    const rec = { 'XMP:GPSDestLatitude': t.lat, 'XMP:GPSDestLongitude': t.lon }
    const aim = pickAim(rec, undefined, A)
    expect(aim.target).toEqual(t)
    expect(aim.direction).toBeCloseTo(90, 1)
    expect(pickAim({ 'XMP:GPSDestLatitude': A.lat, 'XMP:GPSDestLongitude': A.lon }, undefined, A)).toEqual({})
    expect(pickAim({ 'EXIF:GPSImgDirection': 10 }, undefined, A)).toEqual({ direction: 10 })
  })
})

describe('the aim when a photo is moved (tz.md, § 4.21)', () => {
  const north = (m: number): { lat: number; lon: number } => destination(A, 0, m)
  const east = (m: number): { lat: number; lon: number } => destination(A, 90, m)

  it('without the point of what was shot: kept up to 30 m', () => {
    expect(keepAim(A, north(25), 45, undefined)).toEqual({ direction: 45 })
    expect(keepAim(A, north(35), 45, undefined)).toBeNull()
    expect(AIM_KEEP_METERS).toBe(30)
  })

  it('with a point 800 m away: kept up to 400 m, turned to it from the new place', () => {
    const tower = north(800)
    const kept = keepAim(A, east(300), 0, tower)!
    expect(kept.target).toEqual(tower)
    expect(kept.direction).toBeCloseTo(roundDirection(bearing(east(300), tower)), 5)
    expect(kept.direction).toBeGreaterThan(330)
    expect(keepAim(A, east(450), 0, tower)).toBeNull()
  })

  it('with a point close by: never less than 30 m', () => {
    const near = north(20)
    expect(keepAim(A, east(25), 0, near)?.target).toEqual(near)
    expect(keepAim(A, east(35), 0, near)).toBeNull()
  })
})
