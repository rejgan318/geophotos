import { describe, expect, it } from 'vitest'
import { cameraKey, clockText, instantAt, shiftWall, takesClock, withClock } from '@shared/clock'
import type { Photo } from '@shared/photo'
import type { TrackData } from '@shared/track'

const photo = (over: Partial<Photo>): Photo =>
  ({ id: 0, name: 'a.jpg', path: 'D:\\a.jpg', date: '2010-10-15 12:16:40', dateSource: 'shot', coords: null, coordSource: null, address: null, altitude: null, modified: false, ...over }) as Photo

describe('the clock of a camera (tz.md, § 3.9.8)', () => {
  it('moves a wall time by seconds, across midnight and months', () => {
    expect(shiftWall('2010-10-15 12:16:40', 3780)).toBe('2010-10-15 13:19:40')
    expect(shiftWall('2010-10-31 23:59:30', 45)).toBe('2010-11-01 00:00:15')
    expect(shiftWall('2010-10-15 00:00:10', -20)).toBe('2010-10-14 23:59:50')
    expect(shiftWall('not a date', 10)).toBe('not a date')
  })

  it('applies the correction of the photo\'s camera from the time in its file; again — not twice; none — back', () => {
    const canon = photo({ camera: 'Canon EOS 5D Mark II' })
    const once = withClock(canon, { 'Canon EOS 5D Mark II': 3780 })
    expect(once.date).toBe('2010-10-15 13:19:40')
    expect(once.clock).toBe(3780)
    // A new correction replaces the old one, from the file's time.
    const twice = withClock(once, { 'Canon EOS 5D Mark II': -60 })
    expect(twice.date).toBe('2010-10-15 12:15:40')
    expect(withClock(twice, {}).date).toBe('2010-10-15 12:16:40')
    expect('clock' in withClock(twice, {})).toBe(false)
    // Another camera is not touched.
    expect(withClock(photo({ camera: 'iPhone 14 Pro Max' }), { 'Canon EOS 5D Mark II': 3780 }).date).toBe('2010-10-15 12:16:40')
  })

  it('photos without a model share one correction; a file date and a track take none', () => {
    expect(cameraKey(photo({}))).toBe('')
    expect(withClock(photo({}), { '': 60 }).date).toBe('2010-10-15 12:17:40')
    expect(takesClock(photo({ dateSource: 'file' }))).toBe(false)
    expect(takesClock(photo({ dateSource: 'name' }))).toBe(true)
    expect(takesClock(photo({ track: {} as Photo['track'] }))).toBe(false)
  })

  it('the instant of a track at the point of its line nearest to a drop', () => {
    const t0 = Date.UTC(2010, 9, 15, 10, 0, 0)
    const track = { segments: [[
      { lat: 48.85, lon: 2.29, t: t0, ele: null },
      { lat: 48.85, lon: 2.30, t: t0 + 100_000, ele: null },
      { lat: 48.86, lon: 2.30, t: t0 + 200_000, ele: null }
    ]] } as unknown as TrackData
    // A quarter of the way along the first leg, a little off the line.
    expect(instantAt(track, { lat: 48.85001, lon: 2.2925 })).toBe(t0 + 25_000)
    // Past the end: the end.
    expect(instantAt(track, { lat: 48.87, lon: 2.30 })).toBe(t0 + 200_000)
    expect(instantAt({ segments: [[{ lat: 1, lon: 1, t: null, ele: null }]] } as unknown as TrackData, { lat: 1, lon: 1 })).toBeNull()
  })

  it('the correction as the status bar shows it', () => {
    expect(clockText(3780)).toBe('+1:03')
    expect(clockText(-750)).toBe('−0:12:30')
    expect(clockText(5)).toBe('+0:00:05')
  })
})
