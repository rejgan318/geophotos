import { describe, expect, it } from 'vitest'
import { PLACE_HISTORY_SIZE, PlaceHistory, type Place } from '@shared/place-history'

const at = (n: number, current: string | null = `p${n}.jpg`): Place => ({ center: { lat: 48 + n / 100, lon: 2 }, zoom: 15, current, selected: current ? [current] : [] })

describe('back and forward through places (tz.md, § 4.23)', () => {
  it('back returns the places before the jumps, forward goes again, as in a browser', () => {
    const h = new PlaceHistory()
    h.jumped(at(1))
    h.jumped(at(2))
    // Now at place 3.
    expect(h.goBack(at(3))).toEqual(at(2))
    expect(h.goBack(at(2))).toEqual(at(1))
    expect(h.goBack(at(1))).toBeNull()
    expect(h.goForward(at(1))).toEqual(at(2))
    expect(h.goForward(at(2))).toEqual(at(3))
    expect(h.goForward(at(3))).toBeNull()
  })

  it('a new jump after going back drops what was forward', () => {
    const h = new PlaceHistory()
    h.jumped(at(1))
    expect(h.goBack(at(2))).toEqual(at(1))
    expect(h.canForward).toBe(true)
    h.jumped(at(1))
    expect(h.canForward).toBe(false)
  })

  it('arrow steps one after another are one jump; anything else in between starts a new one', () => {
    const h = new PlaceHistory()
    h.jumped(at(1), 'arrows')
    h.jumped(at(2), 'arrows')
    h.jumped(at(3), 'arrows')
    expect(h.goBack(at(4))).toEqual(at(1))
    const g = new PlaceHistory()
    g.jumped(at(1), 'arrows')
    g.breakStreak()
    g.jumped(at(2), 'arrows')
    expect(g.goBack(at(3))).toEqual(at(2))
  })

  it('the same place is not kept twice, and is passed over when going back', () => {
    const h = new PlaceHistory()
    h.jumped(at(1))
    h.jumped(at(1))
    h.jumped(at(2))
    expect(h.goBack(at(2))).toEqual(at(1))
    expect(h.canBack).toBe(false)
  })

  it(`keeps ${PLACE_HISTORY_SIZE} places; clear forgets them`, () => {
    const h = new PlaceHistory()
    for (let i = 0; i < PLACE_HISTORY_SIZE + 10; i++) h.jumped(at(i))
    let n = 0
    let now = at(1000)
    for (let p = h.goBack(now); p; p = h.goBack(now)) {
      now = p
      n++
    }
    expect(n).toBe(PLACE_HISTORY_SIZE)
    expect(now).toEqual(at(10))
    h.clear()
    expect(h.canBack || h.canForward).toBe(false)
  })
})
