import type { Clocks } from './clock'
import type { Address, LatLon, Photo } from './photo'
import type { Place } from './search'

/**
 * Undo and Redo of coordinate changes (tz.md, § 6.6): one step is one action — a marker moved
 * with all its photos, a drop, a paste into the selected photos, Ctrl+Del, photos dropped onto a
 * track; photos taken off the strip (Del); and (§ 5.3) a change of the favourite places. Saving,
 * adding and taking off files keep the history (since 0.61.0): the steps know their photos by path.
 * It starts again with another project and when a utility has rewritten files.
 */
export type UndoKind = 'place' | 'paste' | 'clear' | 'track' | 'direction' | 'deleteAddress' | 'deleteAltitude' | 'favorites' | 'clock' | 'removal'

/**
 * What a step puts back: the coordinates of a photo with what goes with them. Where the file has
 * its coordinates (`coordSource`) is not part of it: that is about the file, which may have been
 * saved since.
 */
export interface PhotoState {
  path: string
  coords: LatLon | null
  address: Address | null
  altitude: number | null
  /** Absent — none (§ 4.21). */
  direction?: number
  /** The point of what was shot; absent — none (§ 4.21). */
  target?: LatLon
}

export interface UndoStep<R = never> {
  kind: UndoKind
  /** Steps of one drop onto a track come one photo at a time: the same group joins them. */
  group?: number
  states: PhotoState[]
  /** A step of the favourite places (kind 'favorites'): the whole list before it. */
  favorites?: Place[]
  /** A correction of a camera's clock (kind 'clock', tz.md, § 3.9.8): all the corrections before it. */
  clocks?: Clocks
  /** Photos taken off the strip (kind 'removal'): what gives them back, as main keeps it. */
  removal?: { count: number; data: R }
}

const key = (path: string): string => path.toLowerCase()

export const stateOf = (p: Photo): PhotoState => ({
  path: p.path,
  coords: p.coords,
  address: p.address,
  altitude: p.altitude,
  ...(p.direction !== undefined ? { direction: p.direction } : {}),
  ...(p.target !== undefined ? { target: p.target } : {})
})

export class UndoHistory<R = never> {
  private undoSteps: UndoStep<R>[] = []
  private redoSteps: UndoStep<R>[] = []

  /** A change was made: how the changed photos were before it. Redo is gone. */
  record(kind: UndoKind, before: readonly Photo[], group?: number): void {
    if (!before.length) return
    this.redoSteps = []
    const last = this.undoSteps.at(-1)
    if (group !== undefined && last && last.group === group) {
      // The same drop: a photo already in the step keeps its first (earliest) state.
      for (const p of before) if (!last.states.some((s) => key(s.path) === key(p.path))) last.states.push(stateOf(p))
      return
    }
    this.undoSteps.push({ kind, ...(group !== undefined ? { group } : {}), states: before.map(stateOf) })
  }

  /**
   * A correction of a camera's clock with the photo dropped to set it (§ 3.9.8): one step — the
   * corrections before it and how the photo was. Redo is gone.
   */
  recordClock(before: readonly Photo[], clocks: Clocks): void {
    this.redoSteps = []
    this.undoSteps.push({ kind: 'clock', states: before.map(stateOf), clocks: { ...clocks } })
  }

  /** Photos were taken off the strip (Del). `redone` — by Redo: the other steps of Redo stay. */
  recordRemoval(count: number, data: R, redone = false): void {
    if (!redone) this.redoSteps = []
    this.undoSteps.push({ kind: 'removal', states: [], removal: { count, data } })
  }

  /** A photo goes by another path now (a JPEG joined its RAW, tz.md, § 3.4): its steps follow it. */
  rename(from: string, to: string): void {
    for (const step of [...this.undoSteps, ...this.redoSteps]) {
      step.states = step.states.map((s) => (key(s.path) === key(from) ? { ...s, path: to } : s))
    }
  }

  /** Files that are no longer photos by themselves (the MOV of a live photo): out of their steps. */
  forget(paths: readonly string[]): void {
    const gone = new Set(paths.map(key))
    const rest = (steps: UndoStep<R>[]): UndoStep<R>[] =>
      steps.flatMap((step) => {
        if (!step.states.some((s) => gone.has(key(s.path)))) return [step]
        const states = step.states.filter((s) => !gone.has(key(s.path)))
        return states.length || step.clocks ? [{ ...step, states }] : []
      })
    this.undoSteps = rest(this.undoSteps)
    this.redoSteps = rest(this.redoSteps)
  }

  /** The favourite places changed (§ 5.3): the list before the change. Redo is gone. */
  recordFavorites(before: readonly Place[]): void {
    this.redoSteps = []
    this.undoSteps.push({ kind: 'favorites', states: [], favorites: [...before] })
  }

  /**
   * The step to undo, moving it to Redo with the photos (or the favourites) as they are now;
   * null — nothing to undo.
   */
  undo(photos: readonly Photo[], favorites: readonly Place[] = [], clocks: Clocks = {}): UndoStep<R> | null {
    return this.move(this.undoSteps, this.redoSteps, photos, favorites, clocks)
  }

  /** The step to redo, moving it back to Undo; null — nothing to redo. */
  redo(photos: readonly Photo[], favorites: readonly Place[] = [], clocks: Clocks = {}): UndoStep<R> | null {
    return this.move(this.redoSteps, this.undoSteps, photos, favorites, clocks)
  }

  private move(from: UndoStep<R>[], to: UndoStep<R>[], photos: readonly Photo[], favorites: readonly Place[], clocks: Clocks): UndoStep<R> | null {
    const step = from.pop()
    if (!step) return null
    if (step.favorites) {
      to.push({ kind: step.kind, states: [], favorites: [...favorites] })
      return step
    }
    // Taken off again by Redo, the photos are recorded anew, as they are then (`recordRemoval`).
    if (step.removal) {
      if (to === this.redoSteps) to.push(step)
      return step
    }
    const byPath = new Map(photos.map((p) => [key(p.path), p]))
    const now = step.states.map((s) => byPath.get(key(s.path))).filter((p): p is Photo => !!p)
    to.push({ kind: step.kind, states: now.map(stateOf), ...(step.clocks ? { clocks: { ...clocks } } : {}) })
    return step
  }

  /** What Undo and Redo would do now (the Edit menu): the kind and how many photos. */
  next(): { undo: { kind: UndoKind; count: number } | null; redo: { kind: UndoKind; count: number } | null } {
    const peek = (s: UndoStep<R> | undefined): { kind: UndoKind; count: number } | null =>
      s ? { kind: s.kind, count: s.removal?.count ?? s.states.length } : null
    return { undo: peek(this.undoSteps.at(-1)), redo: peek(this.redoSteps.at(-1)) }
  }

  clear(): void {
    this.undoSteps = []
    this.redoSteps = []
  }
}
