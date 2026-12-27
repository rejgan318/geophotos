/**
 * The thumbnails of a group under the mouse (tz.md, § 4.8.2.1) stand on a loop: the current photo
 * over the group, as over a single marker; the next ones come out from under the group on the
 * right and grow on their way up, the ones before go down on the left, back under the group.
 */

/** The most thumbnails at a time: the current one and three on each side. */
export const RING_PLACES = 7

/** Under the group: small enough to be hidden by its circle. */
const FAR_SCALE = 0.1
const FAR_LIGHT = 0.7
/** The photos next to the current one are no farther than this (as in a group of five), so they are seen well. */
const NEXT_FAR = 0.4

export interface RingPlace {
  /** The photo's index in the group. */
  index: number
  /** From the current photo, in photos: 0 — the current, 1 — the next one, −1 — the one before. */
  offset: number
  /** Sideways: −1…1 of the loop's half width. */
  x: number
  /** Up from the group: 0 — at the group, 1 — where the current photo stands. */
  up: number
  scale: number
  /** Brightness: the far ones are darker. */
  light: number
}

/** The thumbnails of the loop turned to `turn` (in photos: 0 — the first is the current, 1.5 — halfway to the third). */
export function ringPlaces(turn: number, count: number): RingPlace[] {
  const places = Math.min(count, RING_PLACES)
  const out: RingPlace[] = []
  // In a group of three or four the photos next to the current one would stand too far and small.
  const bend = places === 3 || places === 4 ? Math.log(NEXT_FAR) / Math.log(2 / places) : 1
  // Offsets in (−places / 2, places / 2]: each place once; photos come and go under the group.
  const first = Math.floor(turn - places / 2) + 1
  for (let i = first; i < first + places; i++) {
    const offset = i - turn
    // 0 — the current photo, 1 — under the group.
    const far = Math.pow(Math.min(1, Math.abs(offset) / (places / 2)), bend)
    const near = Math.pow(1 - far, 1.5)
    out.push({
      index: ((i % count) + count) % count,
      offset,
      x: Math.sign(offset) * Math.sin(far * Math.PI),
      up: (1 + Math.cos(far * Math.PI)) / 2,
      scale: FAR_SCALE + (1 - FAR_SCALE) * near,
      light: 1 - (1 - FAR_LIGHT) * far
    })
  }
  return out
}

/** How long a photo stays the current one and how long the turn to the next takes, ms: large groups go faster. */
export function ringTiming(count: number): { hold: number; move: number } {
  const k = Math.max(0, Math.min(1, (count - 8) / 32))
  return { hold: Math.round(350 - 200 * k), move: Math.round(400 - 100 * k) }
}
