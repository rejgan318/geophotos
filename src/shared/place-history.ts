import type { LatLon } from './photo'

/**
 * Back and forward through places (tz.md, § 4.23; Alt+← / Alt+→): where one was before a jump of the
 * map, as in a browser. Data never change: it is not Undo (§ 6.6).
 */

/**
 * A place: the map view with the current photo and the selection. Photos by their paths: the ids
 * change when the strip is read anew (Refresh, files added or taken off the strip).
 */
export interface Place {
  center: LatLon
  zoom: number
  current: string | null
  selected: string[]
}

/** How many places are kept back (and forward). */
export const PLACE_HISTORY_SIZE = 50

/** Places are the same when the map shows the same (to about a metre) with the same current photo. */
export function samePlace(a: Place, b: Place): boolean {
  const near = (x: number, y: number): boolean => Math.abs(x - y) < 1e-5
  return a.zoom === b.zoom && near(a.center.lat, b.center.lat) && near(a.center.lon, b.center.lon) && a.current === b.current
}

export class PlaceHistory {
  private back: Place[] = []
  private forward: Place[] = []
  /** The streak of the last place kept (steps by the arrows): the next of the same streak joins it. */
  private streak: string | null = null

  /**
   * A jump from `place`: it is kept to come back to; forward is gone. A jump of the same `streak`
   * as the previous one (arrow steps one after another) is one jump: the place before the first
   * stays. The same place as the last kept one is not kept twice.
   */
  jumped(place: Place, streak: string | null = null): void {
    if (streak !== null && streak === this.streak) return
    this.streak = streak
    this.forward = []
    const last = this.back.at(-1)
    if (last && samePlace(last, place)) return
    this.back.push(place)
    if (this.back.length > PLACE_HISTORY_SIZE) this.back.shift()
  }

  /** Something else happened in between: the next arrow step is a jump of its own. */
  breakStreak(): void {
    this.streak = null
  }

  /** Alt+←: the place to go back to, `now` kept to come forward to; null — nothing back. */
  goBack(now: Place): Place | null {
    return this.step(this.back, this.forward, now)
  }

  /** Alt+→: the place to go forward to, `now` kept to come back to; null — nothing forward. */
  goForward(now: Place): Place | null {
    return this.step(this.forward, this.back, now)
  }

  get canBack(): boolean {
    return this.back.length > 0
  }

  get canForward(): boolean {
    return this.forward.length > 0
  }

  /** Another folder opened: the places of the old one mean nothing. */
  clear(): void {
    this.back = []
    this.forward = []
    this.streak = null
  }

  private step(from: Place[], to: Place[], now: Place): Place | null {
    this.streak = null
    // Places the same as where one is now are passed over: going there would change nothing.
    let place = from.pop()
    while (place && samePlace(place, now)) place = from.pop()
    if (!place) return null
    const last = to.at(-1)
    if (!last || !samePlace(last, now)) to.push(now)
    if (to.length > PLACE_HISTORY_SIZE) to.shift()
    return place
  }
}
