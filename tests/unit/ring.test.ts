import { describe, expect, it } from 'vitest'
import { RING_PLACES, ringPlaces, ringTiming } from '@shared/ring'

const at = (turn: number, count: number, offset: number) => ringPlaces(turn, count).find((p) => Math.abs(p.offset - offset) < 1e-9)!

describe('thumbnails of a group under the mouse (tz.md, § 4.8.2.1)', () => {
  it('starts with the first photo over the group, the next on the right, the last on the left', () => {
    expect(at(0, 60, 0)).toMatchObject({ index: 0, up: 1, scale: 1, light: 1 })
    expect(at(0, 60, 0).x).toBeCloseTo(0)
    expect(at(0, 60, 1).index).toBe(1)
    expect(at(0, 60, 1).x).toBeGreaterThan(0)
    expect(at(0, 60, -1).index).toBe(59)
    expect(at(0, 60, -1).x).toBeLessThan(0)
  })

  it('shows at most seven, each photo once, smaller and lower away from the current, never under the group', () => {
    for (const count of [2, 3, 5, 7, 8, 60])
      for (const turn of [0, 0.3, 0.5, 1, 6.5, 59.9, 130.2]) {
        const all = ringPlaces(turn, count)
        expect(all).toHaveLength(Math.min(count, RING_PLACES))
        expect(new Set(all.map((p) => p.index)).size).toBe(all.length)
        expect(all.every((p) => p.up >= 0 && p.up <= 1)).toBe(true)
      }
    for (const key of ['scale', 'up'] as const) {
      const row = [0, 1, 2, 3].map((k) => at(0, 60, k)[key])
      expect(row).toEqual([...row].sort((a, b) => b - a))
    }
  })

  it('changes photos hidden under the group', () => {
    const coming = ringPlaces(0.5001, 60).reduce((a, b) => (a.offset > b.offset ? a : b))
    expect(coming.index).toBe(4)
    expect(coming.x).toBeCloseTo(0, 2)
    expect(coming.up).toBeCloseTo(0, 2)
    expect(coming.scale).toBeCloseTo(0.1, 2)
    // The second photo of two waits there.
    expect(at(0, 2, 1).up).toBeCloseTo(0)
  })

  it('keeps the photos next to the current one large enough in groups of three and four', () => {
    const five = at(0, 5, 1).scale
    expect(at(0, 3, 1).scale).toBeCloseTo(five)
    expect(at(0, 3, -1).scale).toBeCloseTo(five)
    expect(at(0, 4, 1).scale).toBeCloseTo(five)
    expect(at(0, 4, 2).up).toBeCloseTo(0)
  })

  it('turns faster in a large group', () => {
    expect(ringTiming(5)).toEqual({ hold: 350, move: 400 })
    expect(ringTiming(500)).toEqual({ hold: 150, move: 300 })
  })
})
