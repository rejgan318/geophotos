/**
 * The context menu of a photo (tz.md, § 4.19, 0.34.0): which items it has and which of them are
 * available. The same conditions as the Edit and View menus (§ 4.9); a track has only the items
 * that make sense for it.
 */
export type ContextItem = 'showOnMap' | 'openGoogleMaps' | 'setDirection' | 'getAddress' | 'deleteAddress' | 'getAltitude' | 'deleteAltitude' | 'copyCoords' | 'pasteCoords' | 'clearCoords' | 'removeFromStrip' | 'showInExplorer' | 'openDefault'

export interface ContextItemState {
  item: ContextItem
  enabled: boolean
}

interface Item {
  coords: unknown
  track?: unknown
  address?: unknown
  altitude?: number | null
}

/**
 * `current` — the photo the menu is for (it is the current one); `picked` — the selected ones;
 * `saving` — Save is running (editing waits).
 */
export function contextItems(current: Item, picked: readonly Item[], saving: boolean): ContextItemState[] {
  const photos = picked.filter((p) => !p.track)
  const all: ContextItemState[] = [
    { item: 'showOnMap', enabled: canShowOnMap(current, picked) },
    { item: 'openGoogleMaps', enabled: !!current.coords && !current.track },
    // Where the camera looked, from the menu (§ 4.21): one photo selected, with its point.
    { item: 'setDirection', enabled: !saving && picked.length === 1 && !!current.coords && !current.track },
    // On command, for the selected photos with a point (§§ 5.5, 5.6, 0.49.0): get it while some
    // lack it; delete it when all have it.
    dataItem('address', photos, saving),
    dataItem('altitude', photos, saving),
    { item: 'copyCoords', enabled: !!current.coords && !current.track },
    { item: 'pasteCoords', enabled: !saving && photos.length > 0 },
    { item: 'clearCoords', enabled: !saving && photos.some((p) => p.coords) },
    { item: 'removeFromStrip', enabled: !saving && picked.length > 0 },
    { item: 'showInExplorer', enabled: true },
    { item: 'openDefault', enabled: true }
  ]
  const forTrack: ContextItem[] = ['showOnMap', 'removeFromStrip', 'showInExplorer', 'openDefault']
  return current.track ? all.filter((s) => forTrack.includes(s.item)) : all
}

/**
 * Show on Map (tz.md, § 4.4.2): one selected — the current photo needs its point, a track is shown
 * whole; several (since 0.51.0) — the map fits them, so some of them needs a point or is a track.
 */
export function canShowOnMap(current: Item | undefined, picked: readonly Item[]): boolean {
  if (picked.length > 1) return picked.some((p) => !!p.coords || !!p.track)
  return !!current && (!!current.coords || !!current.track)
}

/**
 * Whether a photo has its address, or an altitude — 0 too, as its mountain in the strip shows
 * (author's decision 2026-12-01); Get Altitude still checks a 0 against the terrain (§ 5.6).
 */
export function hasData(kind: 'address' | 'altitude', p: Item): boolean {
  return kind === 'address' ? !!p.address : p.altitude !== null && p.altitude !== undefined
}

/**
 * Get Address / Delete Address (and the same for the altitude) of the selected photos with a point
 * (tz.md, §§ 5.5, 5.6, 0.49.0): Delete when every one of them has it, else Get — for those that
 * lack it; not available without such photos.
 */
export function dataItem(kind: 'address' | 'altitude', photos: readonly Item[], saving: boolean): ContextItemState {
  const withPoint = photos.filter((p) => p.coords)
  const all = withPoint.length > 0 && withPoint.every((p) => hasData(kind, p))
  const name = kind === 'address' ? 'Address' : 'Altitude'
  return all ? { item: `delete${name}`, enabled: !saving } : { item: `get${name}`, enabled: withPoint.length > 0 }
}

/** Size of the thumbnails in the grid, px (tz.md, § 4.17): Ctrl+wheel, Ctrl + «+» / «−», Ctrl+0. */
export const GRID_THUMB = { min: 80, max: 240, step: 20, normal: 120 } as const

/** The next size: `dir` 1 — larger, -1 — smaller, 0 — the normal size. Kept within the limits, on the steps. */
export function nextGridThumb(size: number, dir: 1 | -1 | 0): number {
  if (dir === 0) return GRID_THUMB.normal
  const snapped = Math.round(size / GRID_THUMB.step) * GRID_THUMB.step
  return Math.min(GRID_THUMB.max, Math.max(GRID_THUMB.min, snapped + dir * GRID_THUMB.step))
}

/** A size read from the state file: a known step within the limits, otherwise the normal size. */
export function validGridThumb(v: unknown): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= GRID_THUMB.min && v <= GRID_THUMB.max && v % GRID_THUMB.step === 0
    ? v
    : GRID_THUMB.normal
}

/**
 * The strip thumbnails (tz.md, § 4.1): from STRIP_THUMB_MIN; up to half the window (the window limits it as it
 * is) and at most STRIP_THUMB_MAX — the thumbnail pictures are made 320 px.
 */
export const STRIP_THUMB_MAX = 320

export const STRIP_THUMB_MIN = 60

/** A size of the strip thumbnails from the state file: a whole number within the limits, otherwise the normal size. */
export function validStripThumb(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v >= STRIP_THUMB_MIN && v <= STRIP_THUMB_MAX ? Math.round(v) : GRID_THUMB.normal
}
