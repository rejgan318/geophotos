import './style.css'
import { clipboardText } from '@shared/coords-parse'
import { photoCounts } from '@shared/edits'
import { formatDuration } from '@shared/duration'
import { makeTranslate } from '@shared/i18n'
import type { MapMode, StripPosition, TrackForMap, ViewMode } from '@shared/ipc'
import type { Address, FolderData, LatLon } from '@shared/photo'
import type { UpdateState } from '@shared/updates'
import { PlaceHistory, type Place } from '@shared/place-history'
import { setDateLocale, statusParts } from './describe'
import { MapView } from './map'
import { PhotoView } from './viewer'
import { HelpView } from './help'
import { AboutView } from './about'
import { EggView } from './eggs'
import { effectiveFilter, matchesFilter, nextFilter, toggleFilter, visibleIds, type StripFilter } from './filter'
import { PENCIL_SVG, PHOTO_SVG, PIN_OFF_SVG, PIN_SVG } from './icons'
import { isNavKey, navigateShown } from './navigation'
import { addSearchBox } from './search'
import {
  clickSelect,
  dragSelection,
  EMPTY_SELECTION,
  restrictSelection,
  selectAll,
  single,
  type Selection
} from './selection'
import { PHOTO_DRAG_TYPE, Strip } from './strip'
import { GRID_THUMB, nextGridThumb, STRIP_THUMB_MAX, STRIP_THUMB_MIN } from '@shared/context-menu'
import type L from './leaflet-global'
import { TrackLayer } from './track-layer'
import { TrackSummaryView } from './track-view'
import { placeAt, photoInstant, placeOnTracks } from '@shared/track-match'
import { instantAt, wallDiff } from '@shared/clock'
import { dropOnPhoto } from '@shared/edits'

const byId = (id: string): HTMLElement => document.getElementById(id)!

/** Text fields keep their own keys (cursor movement, select all). */
function isTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)
}

async function start(): Promise<void> {
  const init = await window.geophotos.init()
  const t = makeTranslate(init.strings)
  setDateLocale(init.dateLocale)

  // Marker colors from the settings, shared by the map and the strip badges (tz.md, §§ 4.3, 4.8.1).
  document.documentElement.style.setProperty('--marker-color', init.map.markers.color)
  document.documentElement.style.setProperty('--marker-selected', init.map.markers.selectedColor)

  const statusPhoto = byId('status-photo')
  const statusNote = byId('status-note')
  const statusCounts = byId('status-counts')
  const statusQueue = byId('status-queue')
  // A new version (tz.md, § 2.5): far right in the status bar; a click restarts or opens the release.
  const statusUpdate = byId('status-update') as HTMLButtonElement
  const showUpdate = (u: UpdateState | null): void => {
    statusUpdate.hidden = !u
    if (!u) return
    statusUpdate.textContent = t(u.kind === 'ready' ? 'update.ready' : 'update.available', { version: u.version })
    statusUpdate.title = t(u.kind === 'ready' ? 'update.readyHint' : 'update.availableHint')
  }
  statusUpdate.addEventListener('click', () => void window.geophotos.applyUpdate())
  showUpdate(init.update)
  window.geophotos.onUpdateState(showUpdate)
  const progress = byId('progress')
  const progressText = byId('progress-text')
  let folder: FolderData | null = null
  /** Whether an item of the strip is a track (tz.md, § 3.9). */
  const isTrackId = (id: number): boolean => !!folder?.photos[id]?.track
  let sel: Selection = EMPTY_SELECTION
  /** Photos being dragged from the strip (drag data cannot be read before the drop). */
  let dragged: number[] | null = null
  /** The photo the drag was started by (a Shift drop sets its camera's clock, tz.md, § 3.9.8). */
  let dragGrab: number | null = null
  /** The tracks of the folder last shown have their data. */
  let tracksReady: Promise<void> = Promise.resolve()
  /** The selection before a drag from the strip began: a drag that was a shaken click goes back to it (§ 4.5). */
  let beforeDrag: Selection | null = null
  let saving = false
  /** Strip filter by the status bar counter (tz.md, § 4.13) and the photos it shows, in strip order. */
  let filter: StripFilter = 'all'
  let order: number[] = []
  /** Map or photo in the main area (Space, View menu). */
  let view: ViewMode = 'map'
  /** Markers or thumbnails on the map (T, View menu; tz.md, § 4.8.3). */
  let mapMode: MapMode = init.map.thumbnails ? 'thumbs' : 'pins'
  /** Where the strip is (View → Strip Position, tz.md, § 4.1); kept by main. */
  let stripPosition: StripPosition = init.stripPosition
  /** The strip over the whole window instead of the map (G, View → Grid, tz.md, § 4.17); not kept. */
  let grid = false
  /** The strip scroll outside the grid: this one is kept for the next run (§ 7.1). */
  let lastScroll = 0
  /** Size of the thumbnails in the grid (§ 4.17); kept by main. */
  let gridThumb = init.gridThumb
  document.documentElement.style.setProperty('--grid-thumb', `${gridThumb}px`)
  /** Size of the thumbnails in the strip (tz.md, § 4.1); the strip is as high (or wide) as they need. */
  let stripThumb = init.stripThumb
  const showStripThumb = (): void => {
    document.documentElement.style.setProperty('--thumb-size', `${stripThumb}px`)
    document.documentElement.style.setProperty('--strip-height', `${stripThumb + 28}px`)
  }
  showStripThumb()

  /**
   * A folder or the last project is being opened (at start, too): the start screen and the
   * "nothing open" line wait for it (tz.md, § 4.18), so neither flashes for a moment.
   */
  let opening = init.opening
  const showStatus = (): void => {
    const p = sel.current === null ? undefined : folder?.photos[sel.current]
    if (!folder) {
      if (!opening) statusPhoto.textContent = t('status.noFolder')
    }
    else if (!p) statusPhoto.textContent = t('status.noSelection')
    // Name, then dim: date, size, length of a video (tz.md, § 4.13). The coordinates are copied
    // by Ctrl+C, "modified" is the pencil badge in the strip.
    else {
      const span = (cls: string, text: string): HTMLSpanElement => {
        const s = document.createElement('span')
        s.className = cls
        s.textContent = text
        return s
      }
      const { name, rest } = statusParts(p, t)
      const parts: HTMLElement[] = []
      if (sel.ids.size > 1) parts.push(span('st-count', t('status.selected', { count: sel.ids.size })))
      parts.push(span('st-name', name))
      rest.forEach((text, i) => {
        if (i > 0) parts.push(span('st-sep', '·'))
        parts.push(span('st-meta', text))
      })
      statusPhoto.replaceChildren(...parts)
    }
  }

  // The counter is three buttons that filter the strip; a second click on the active one
  // switches the filter off (tz.md, § 4.13).
  const filterButtons = (
    [
      ['all', 'filter.total', 'total', PHOTO_SVG],
      ['coords', 'filter.withCoords', 'withCoords', PIN_SVG],
      ['noCoords', 'filter.withoutCoords', 'withoutCoords', PIN_OFF_SVG],
      ['modified', 'filter.modified', 'modified', PENCIL_SVG]
    ] as const
  ).map(([key, label, count, svg]) => {
    // The same icons as the strip badges, with the number (tz.md, § 4.13); the words are in the tooltip.
    const b = document.createElement('button')
    b.type = 'button'
    b.className = `filter-btn ${key}`
    const icon = document.createElement('span')
    icon.className = 'filter-icon'
    icon.innerHTML = svg
    const num = document.createElement('span')
    num.className = 'filter-count'
    b.append(icon, num)
    b.addEventListener('click', () => setFilter(toggleFilter(filter, key)))
    statusCounts.append(b)
    return { key, label, count, b, num }
  })

  const showCounts = (): void => {
    const counts = photoCounts(folder?.photos ?? [])
    for (const { key, label, count, b, num } of filterButtons) {
      const n = counts[count]
      num.textContent = String(n)
      b.title = `${t(label, { n })}
${t(key === 'all' ? 'filter.allHint' : 'filter.hint')}`
      b.setAttribute('aria-label', t(label, { n }))
      b.classList.toggle('active', filter === key)
      b.setAttribute('aria-pressed', String(filter === key))
      // A filter no photo passes is not available.
      b.disabled = key !== 'all' && n === 0
    }
  }

  /** Shows in the strip and on the map the photos that pass the filter; hidden photos leave the selection. */
  const applyFilter = (): void => {
    const photos = folder?.photos ?? []
    // An active filter that became empty falls back to "all"; the map does not move.
    filter = effectiveFilter(photos, filter)
    order = visibleIds(photos, filter)
    const shown = new Set(order)
    strip.setShown(shown, t('filter.empty'))
    map.setShown(shown)
    showCounts()
    // A photo is always selected (tz.md, § 4.4): hidden ones leave, the first shown one comes in.
    const next = restrictSelection(sel, order)
    if (next !== sel) select(next)
    else reportState()
  }

  const setFilter = (f: StripFilter): void => {
    if (f === filter) return
    filter = f
    applyFilter()
    // The current photo stays in view if it is still shown.
    strip.setSelection(sel)
    // A click on a filter shows its photos on the map, as opening a folder does (§ 5.2);
    // live changes of the filter (after editing or saving) do not move the map.
    map.fitMarkers()
  }

  let noteTimer: number | undefined
  const note = (text: string): void => {
    window.clearTimeout(noteTimer)
    statusNote.textContent = text
  }
  /** A message that goes away by itself after a few seconds. */
  const shortNote = (text: string): void => {
    note(text)
    noteTimer = window.setTimeout(() => {
      if (statusNote.textContent === text) statusNote.textContent = ''
    }, 3000)
  }

  /** What the last Ctrl+C took from a photo: the clipboard text and the data that goes with it. */
  let copied: { text: string; address: Address | null; altitude: number | null } | null = null

  /** Ctrl+C: the current photo's coordinates, address and altitude (tz.md, § 4.10). */
  const copyCoords = (): void => {
    const p = sel.current === null ? undefined : folder?.photos[sel.current]
    if (!p) return
    if (!p.coords) return shortNote(t('clipboard.noCoords'))
    const text = clipboardText(p.coords)
    void window.geophotos.writeClipboard(text)
    // The address and altitude go along while the clipboard still holds this text (§ 4.10).
    copied = { text, address: p.address, altitude: p.altitude }
  }

  /**
   * Ctrl+V: files copied in Explorer are added to the project (main does it, § 4.12.1); otherwise
   * coordinates from the clipboard (copied from a photo, a map link, Wikipedia…, §§ 4.12, 4.12.1)
   * for all selected photos; the map pans to them if they are off screen.
   */
  const pasteCoords = async (): Promise<void> => {
    if (saving) return
    const pasted = await window.geophotos.readClipboard()
    if (pasted.kind === 'files' || !folder || !sel.ids.size) return
    const { text, coords } = pasted
    if (!coords) return shortNote(t('clipboard.nothing'))
    // Copied from a photo here (the clipboard was not changed since): its address and altitude
    // too; from elsewhere: only the coordinates.
    const extra = copied && copied.text === text.trim() ? { address: copied.address, altitude: copied.altitude } : undefined
    await setCoords([...sel.ids], coords, extra)
    if (view === 'map') map.reveal(coords)
  }

  /** Del (§ 6.6): the selected photos or track leave the strip; main asks first if some have unsaved changes. */
  const removeFromStrip = (): void => {
    if (!folder || saving || !sel.ids.size) return
    void window.geophotos.removePhotos({ generation: folder.generation, ids: [...sel.ids] })
  }

  /** Ctrl+Del: the selected photos lose their coordinates (and address, altitude) until Save. */
  const clearCoords = (): void => {
    if (!folder || saving || !sel.ids.size) return
    void setCoords([...sel.ids].filter((id) => !isTrackId(id)), null)
  }

  /** Ctrl+A: all photos shown in the strip (§ 4.4). */
  const selectAllShown = (): void => {
    if (folder) select(selectAll(sel, order, isTrackId))
  }

  /** The one place where the selection changes: strip, map, status and main follow it. */
  /** `pan` false: the map stays where it is (a photo picked up to be dragged, tz.md, § 4.5). */
  /**
   * `streak` — the arrow keys (§ 4.23): steps one after another that take the map along are one
   * jump of the back and forward history.
   */
  const select = (next: Selection, pan = true, streak: string | null = null): void => {
    // If the map goes to the new current photo, where it was is kept for Alt+← (§ 4.23).
    if (pan) jumpFrom(sel, streak)
    if (streak === null) visited.breakStreak()
    sel = next
    strip.setSelection(sel)
    map.setSelection(sel.ids, sel.current, pan)
    showHint()
    if (view === 'map' && pan) tracks.revealHint()
    // The selected track is wider; if it is wholly off the map, the map shows it (tz.md, § 3.9.4).
    const track = sel.current !== null && isTrackId(sel.current) ? sel.current : null
    tracks.setCurrent(track)
    if (track !== null && view === 'map' && pan) tracks.reveal(track)
    showStatus()
    showPhoto()
    reportState()
  }

  /**
   * The place of the current photo on a track (tz.md, § 3.9.7): only for a photo without
   * coordinates whose time falls into a track.
   */
  const showHint = (): void => {
    const p = sel.current === null ? undefined : folder?.photos[sel.current]
    const zoned = tracks.zoned()
    const place = p && !p.track && !p.coords ? placeOnTracks(p, zoned) : null
    tracks.showHint(place?.at ?? null)
    // The other selected photos without coordinates: small rings where they would go.
    tracks.showSelectedPlaces(
      [...sel.ids].flatMap((id) => {
        const q = id === sel.current ? undefined : folder?.photos[id]
        const at = q && !q.track && !q.coords ? placeOnTracks(q, zoned)?.at : null
        return at ? [at] : []
      })
    )
  }

  /** The place of a photo on one track (§ 3.9.7); null — none (no time, outside, a track itself). */
  const placeOn = (id: number, trackId: number): LatLon | null => {
    const p = folder?.photos[id]
    const tr = tracks.data(trackId)
    if (!p || p.track || !tr) return null
    const t = photoInstant(p, tr.zone)
    return t === null ? null : placeAt(tr.data, t)
  }

  /** Main keeps the selection (Save Selected, last session) and the View menu state. */
  const reportState = (): void => {
    window.geophotos.reportState({ ids: [...sel.ids], current: sel.current, filter, view, mapMode, grid })
  }

  /** The photo view, or for a track the track view (tz.md, §§ 4.14, 3.9.6). */
  const showPhoto = (): void => {
    const p = sel.current === null ? null : (folder?.photos[sel.current] ?? null)
    if (view === 'photo' && p?.track) {
      viewer.setVisible(false)
      enterTrackView(p.id)
      return
    }
    leaveTrackView()
    viewer.setVisible(view === 'photo')
    viewer.show(p, folder?.generation ?? 0)
  }

  /** Where the map was before the track view: it comes back after it (§ 3.9.6). */
  /**
   * Where the map was before the track view, and the item that was current then: the map comes
   * back there (§ 3.9.6) — unless another item became current meanwhile; then the map shows it.
   */
  let mapBefore: { center: L.LatLng; zoom: number; item: number | null } | null = null
  const enterTrackView = (id: number): void => {
    const p = folder?.photos[id]
    const data = tracks.data(id)
    if (!p || !data) {
      leaveTrackView()
      summary.hide()
      return
    }
    if (!mapBefore) mapBefore = { center: map.leaflet.getCenter(), zoom: map.leaflet.getZoom(), item: id }
    map.setStill(true)
    tracks.showOnly(id)
    summary.show(p.name, data, tracks.colorOf(p))
    showTrackPhotos(data)
    // The whole track in the room the summary and the profile leave (tz.md, § 3.9.6).
    tracks.fit(id, { animate: false, ...summary.margins() })
  }
  /**
   * The photos taken during the track in the track view (§ 3.9.6), with their moments: at their
   * own coordinates if they have them, else where the track was then (if it was recorded).
   */
  let trackPhotos = new Map<number, number>()
  const showTrackPhotos = (data: TrackForMap): void => {
    const times = data.data.segments.flat().flatMap((q) => (q.t === null ? [] : [q.t]))
    trackPhotos = new Map()
    const list: { id: number; name: string; at: LatLon; placed: boolean }[] = []
    if (times.length) {
      const start = Math.min(...times)
      const end = Math.max(...times)
      for (const p of folder?.photos ?? []) {
        if (p.track || !matchesFilter(p, filter)) continue
        const t = photoInstant(p, data.zone)
        if (t === null || t < start || t > end) continue
        const at = p.coords ?? placeAt(data.data, t)
        if (!at) continue
        trackPhotos.set(p.id, t)
        list.push({ id: p.id, name: p.name, at, placed: !p.coords })
      }
    }
    tracks.showPhotos(list, init.map.hoverThumbSize)
  }
  /**
   * Photos onto a track (its thumbnail in the strip, or the map in the track view): each to its place
   * by its time (tz.md, § 3.9.7); photos with no place there do not change — the status bar says how
   * many were placed. One Undo step (§ 6.6).
   */
  const dropOnTrack = async (ids: readonly number[], track: number): Promise<void> => {
    const group = Date.now()
    const photos = ids.filter((id) => !isTrackId(id))
    let placed = 0
    for (const id of photos) {
      const at = placeOn(id, track)
      if (!at) continue
      await setCoords([id], at, undefined, group)
      placed++
    }
    if (placed < photos.length) shortNote(t('track.placed', { placed, count: photos.length }))
    // The track view shows the photos at their new places.
    const data = tracks.onlyId === track ? tracks.data(track) : null
    if (data) showTrackPhotos(data)
  }
  /**
   * A drop with Shift onto a track line (tz.md, § 3.9.8): the photo the drag was started by belongs
   * where it was dropped; the difference between the track's time there and the photo's time is
   * how far its camera's clock is. Main asks whether to take it for all photos of that camera; the
   * photo goes onto the line in any case, the others dropped with it — by their (new) times.
   */
  const shiftDrop = async (ids: readonly number[], px: L.Point): Promise<void> => {
    const track = tracks.trackAt(px)
    const tr = track === null ? null : tracks.data(track)
    if (!folder || track === null || !tr) return
    const grab = dragGrab !== null && ids.includes(dragGrab) ? dragGrab : ids[0]!
    const p = folder.photos[grab]
    const ll = map.leaflet.containerPointToLatLng(px)
    const tTrack = instantAt(tr.data, { lat: ll.lat, lon: ll.lng })
    const tPhoto = p && !p.track ? photoInstant(p, tr.zone) : null
    const onLine = (tTrack === null ? null : placeAt(tr.data, tTrack)) ?? { lat: ll.lat, lon: ll.lng }
    const others = ids.filter((id) => id !== grab)
    if (!p || p.track || tTrack === null || tPhoto === null) {
      // No time to compare: an ordinary drop onto the line.
      if (dropTrack([...ids], px) !== null) await dropOnTrack(ids, track)
      else await setCoords([...ids], onLine)
      return
    }
    const seconds = (p.clock ?? 0) + Math.round((tTrack - tPhoto) / 1000)
    const before = folder
    const paths = others.map((id) => folder!.photos[id]!.path)
    const trackPath = folder.photos[track]!.path
    const taken = await window.geophotos.setClock({ generation: folder.generation, id: grab, coords: onLine, seconds })
    if (!taken) {
      await setCoords([grab], onLine)
      if (others.length) await dropOnTrack(others, track)
      return
    }
    // The strip came anew with the new times; the others by their paths, once its tracks are read.
    if (folder === before) return
    await tracksReady
    const now = folder as FolderData | null
    if (!now) return
    const byPath = new Map(now.photos.map((q) => [q.path, q.id] as const))
    const rest = paths.flatMap((x) => byPath.get(x) ?? [])
    const newTrack = byPath.get(trackPath)
    if (rest.length && newTrack !== undefined) await dropOnTrack(rest, newTrack)
  }
  /**
   * A drop with Shift onto a photo of another camera in the strip (tz.md, § 3.9.9 «Поправка часов по
   * снимку»): `grab` was taken at the time of `target`; the difference is how far its camera's clock
   * is. Main asks whether to take it for all photos of that camera; the coordinates go by § 4.5 in
   * any case — with the correction in one Undo step, or (no) as an ordinary drop.
   */
  const shiftDropOnPhoto = async (ids: readonly number[], grab: number, target: number): Promise<void> => {
    if (!folder) return
    const p = folder.photos[grab]
    const q = folder.photos[target]
    const diff = p?.date && q?.date ? wallDiff(q.date, p.date) : null
    const drop = dropOnPhoto(folder.photos, [...ids], target)
    if (!p || diff === null) {
      if (drop) await setCoords(drop.ids, drop.coords)
      return
    }
    const seconds = (p.clock ?? 0) + diff
    const taken = await window.geophotos.setClock({ generation: folder.generation, id: grab, seconds, target, ...(drop ? { drop } : {}) })
    if (!taken && drop) await setCoords(drop.ids, drop.coords)
  }
  /** The track under this point of the map that some of these photos have a place on; null — none. */
  const dropTrack = (ids: readonly number[], px: L.Point): number | null => {
    const track = tracks.trackAt(px)
    return track !== null && ids.some((id) => placeOn(id, track) !== null) ? track : null
  }
  const leaveTrackView = (): void => {
    trackPhotos = new Map()
    if (!summary.visible && !mapBefore) return
    summary.hide()
    tracks.showOnly(null)
    map.setStill(false)
    const before = mapBefore
    mapBefore = null
    if (!before) return
    map.leaflet.setView(before.center, before.zoom, { animate: false })
    const cur = sel.current
    if (cur === null || cur === before.item) return
    // Another track became current in the track view: the map shows the whole of it; a photo —
    // its marker, if it is off the map (§ 4.4.2).
    if (isTrackId(cur)) tracks.fit(cur, { animate: false })
    else map.revealCurrent()
  }

  /** Double click, C, View → Show on Map: the current photo on the map (tz.md, § 4.4.2). */
  /**
   * Back and forward through places (tz.md, § 4.23; Alt+← / Alt+→, the side buttons of the mouse):
   * where one was before the map jumped (a click on a photo, C, search, favourites, Undo) — the
   * map view with the current photo and the selection. Moves by hand are never kept: a jump is a
   * move of the map that starts while one is expected (`jumpFrom`).
   */
  const visited = new PlaceHistory()
  let expected: { place: Place; streak: string | null } | null = null
  let expectedTimer: number | undefined
  /**
   * Going back or forward, or a folder being shown (the map fits its photos): what the map does
   * meanwhile is not a jump.
   */
  let goingToPlace = false
  let loadingFolder = false
  const placeOf = (s: Selection): Place | null => {
    if (!folder) return null
    const path = (id: number): string | undefined => folder?.photos[id]?.path
    try {
      const c = map.leaflet.getCenter()
      return {
        center: { lat: c.lat, lon: c.lng },
        zoom: map.leaflet.getZoom(),
        current: s.current === null ? null : (path(s.current) ?? null),
        selected: [...s.ids].flatMap((id) => path(id) ?? [])
      }
    } catch {
      // The map has no view yet.
      return null
    }
  }
  /**
   * The map may jump now (with `s` the selection before it): if it moves within a moment, where it
   * was is kept. Animated zooms start a frame later, the fan of a group after its zoom.
   */
  const jumpFrom = (s: Selection = sel, streak: string | null = null): void => {
    if (goingToPlace || loadingFolder) return
    const place = placeOf(s)
    if (!place) return
    expected = { place, streak }
    window.clearTimeout(expectedTimer)
    expectedTimer = window.setTimeout(() => (expected = null), 400)
  }
  const goToPlace = (dir: 'back' | 'forward'): void => {
    const now = placeOf(sel)
    if (!now || !folder) return
    const place = dir === 'back' ? visited.goBack(now) : visited.goForward(now)
    if (!place) return
    expected = null
    goingToPlace = true
    try {
      toMap()
      // The photos still in the strip and shown; one that is not — only the map view (§ 4.23).
      const shown = new Map(order.map((id) => [folder!.photos[id]!.path, id] as const))
      const cur = place.current === null ? undefined : shown.get(place.current)
      if (cur !== undefined) {
        const ids = new Set(place.selected.flatMap((p) => shown.get(p) ?? []))
        ids.add(cur)
        select({ ids, current: cur, anchor: cur }, false)
      }
      map.leaflet.setView([place.center.lat, place.center.lon], place.zoom, { animate: false })
    } finally {
      goingToPlace = false
    }
  }

  /** Ctrl+F, Edit → Find Place (tz.md, § 5.3): the map with the search field and the list of places. */
  const findPlace = (): void => {
    toMap()
    // A favourite's name being edited over the map is left as it was.
    map.leaflet.closePopup()
    places.focus()
  }

  /** The map on screen: out of the grid, the photo view and the track view. */
  const toMap = (): void => {
    if (grid) leaveGrid()
    if (view === 'photo') toggleView()
    leaveTrackView()
  }

  const showOnMap = (): void => {
    // From the grid: back to the map first (tz.md, § 4.17).
    if (grid) leaveGrid()
    if (sel.current === null) return
    // Several selected: the map fits all of them with a point, the tracks whole (§ 4.4.2, 0.51.0);
    // Ctrl+A, then C — the whole strip.
    if (sel.ids.size > 1) {
      const ids = [...sel.ids]
      const b = ids.filter(isTrackId).reduce<L.LatLngBounds | null>((acc, id) => {
        const tb = tracks.bounds(id)
        return tb ? (acc ? acc.extend(tb) : tb) : acc
      }, null)
      const points = ids.filter((id) => !isTrackId(id) && !!folder?.photos[id]?.coords)
      if (!points.length && !b) return
      if (view === 'photo') toggleView()
      jumpFrom()
      map.fitPhotos(points, b)
      return
    }
    const p = folder?.photos[sel.current]
    // A track: the whole of it (tz.md, § 3.9.4).
    if (p?.track) {
      if (view === 'photo') toggleView()
      jumpFrom()
      tracks.fit(p.id)
      return
    }
    if (!p?.coords) return
    if (view === 'photo') toggleView()
    jumpFrom()
    map.showOnMap(sel.current)
  }

  /**
   * The map place, tile source and strip scroll go to main for the next run (tz.md, § 7.1),
   * once they settle.
   */
  let viewTimer: number | undefined
  const reportView = (): void => {
    window.clearTimeout(viewTimer)
    viewTimer = window.setTimeout(
      () => {
        if (!grid) lastScroll = strip.scroll
        window.geophotos.reportView({ ...map.view(), scroll: lastScroll })
      },
      300
    )
  }

  /** T and View menu: markers or thumbnails on the map. */
  const toggleThumbnails = (): void => {
    mapMode = mapMode === 'pins' ? 'thumbs' : 'pins'
    map.setThumbnails(mapMode === 'thumbs')
    eggs.setThumbnails(mapMode === 'thumbs')
    reportState()
  }

  /** Space and View menu: the map or the current photo (tz.md, § 4.14.1); in the grid, the grid or the photo. */
  const toggleView = (): void => {
    view = view === 'map' ? 'photo' : 'map'
    applyLayout()
    showPhoto()
    if (view === 'map') map.invalidateSize()
    reportState()
  }

  /**
   * The window follows the strip position and the grid (tz.md, §§ 4.1, 4.17): the strip at the
   * bottom or on the left of the map; the grid instead of the map; the photo view from the grid
   * over the whole window.
   */
  const applyLayout = (): void => {
    const cls = document.body.classList
    cls.toggle('strip-left', stripPosition === 'left')
    cls.toggle('grid', grid)
    cls.toggle('grid-photo', grid && view === 'photo')
    strip.setLayout(grid ? 'grid' : stripPosition)
    map.invalidateSize()
  }

  /** G and View → Grid; leaving it, the map comes back (also from the photo view). */
  const toggleGrid = (): void => {
    if (grid) return leaveGrid()
    if (!folder) return
    grid = true
    view = 'map'
    applyLayout()
    showPhoto()
    reportState()
  }

  const leaveGrid = (): void => {
    if (!grid) return
    grid = false
    view = 'map'
    applyLayout()
    showPhoto()
    // The strip back where it was outside the grid, with the current photo in view.
    strip.revealCurrent()
    reportState()
  }

  /** The strip thumbnails at this size (the dragged edge, Ctrl+wheel; tz.md, § 4.1), kept when `save`. */
  const setStripThumb = (size: number, save: boolean): void => {
    // Up to half the window (height at the bottom, width on the left), and the pictures' own size.
    const work = byId('work').getBoundingClientRect()
    const half = (stripPosition === 'left' ? work.width : work.height) / 2 - 28
    const max = Math.max(STRIP_THUMB_MIN, Math.min(STRIP_THUMB_MAX, half))
    const next = Math.round(Math.min(max, Math.max(STRIP_THUMB_MIN, size)))
    if (next !== stripThumb) {
      stripThumb = next
      strip.keepCurrent(showStripThumb)
    }
    if (save) window.geophotos.action({ type: 'stripThumb', size: stripThumb })
  }

  /**
   * Ctrl+wheel, Ctrl + «+» / «−», Ctrl+0 (tz.md, §§ 4.17, 4.1): the thumbnails of the grid, or of the
   * strip outside it; the current photo stays in view.
   */
  const zoomGrid = (dir: 1 | -1 | 0): void => {
    if (!grid) return setStripThumb(dir === 0 ? GRID_THUMB.normal : stripThumb + dir * GRID_THUMB.step, true)
    if (view !== 'map') return
    const next = nextGridThumb(gridThumb, dir)
    if (next === gridThumb) return
    gridThumb = next
    strip.keepCurrent(() => document.documentElement.style.setProperty('--grid-thumb', `${gridThumb}px`))
    window.geophotos.action({ type: 'gridThumb', size: gridThumb })
  }

  /**
   * The context menu of a photo (tz.md, § 4.19): a photo not selected becomes the only selected
   * one; a selected one becomes the current one, the selection stays (as in Explorer).
   */
  const openContextMenu = (id: number, x: number, y: number): void => {
    if (!folder) return
    if (!sel.ids.has(id)) select(single(id))
    else if (sel.current !== id) select({ ids: sel.ids, current: id, anchor: sel.anchor })
    window.geophotos.action({ type: 'contextMenu', x, y })
  }

  /**
   * A right click on a group (tz.md, § 4.19): its photos become selected — unless they all are, then
   * the selection stays — and the usual menu opens. Neither the map nor the fan moves.
   */
  const openGroupMenu = (ids: number[], x: number, y: number): void => {
    if (!folder) return
    const first = ids[0]!
    const all = ids.every((id) => sel.ids.has(id))
    select({ ids: all ? sel.ids : new Set(ids), current: first, anchor: all ? sel.anchor : first }, false)
    window.geophotos.action({ type: 'contextMenu', x, y })
  }

  /** The Menu key or Shift+F10: the context menu of the current photo, at its thumbnail or mid-window. */
  const contextMenuFromKeyboard = (): void => {
    if (sel.current === null) return
    const at = strip.currentPoint() ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 }
    openContextMenu(sel.current, at.x, at.y)
  }

  const setStripPosition = (p: StripPosition): void => {
    stripPosition = p
    applyLayout()
    reportView()
  }

  /** New coordinates for the photos; null removes them (Del, tz.md, § 6.6). */
  const setCoords = async (
    ids: number[],
    coords: LatLon | null,
    copiedData?: { address: Address | null; altitude: number | null },
    group?: number,
    from?: LatLon
  ): Promise<void> => {
    if (!folder || saving || !ids.length) return
    note('')
    await window.geophotos.setCoords({
      ids,
      coords,
      ...(copiedData ? { copied: copiedData } : {}),
      ...(group !== undefined ? { group } : {}),
      ...(from ? { from } : {})
    })
  }

  // Photo ids are their positions in the strip, so they double as indexes.
  const map = new MapView(byId('map'), init.map, {
    onMarkerContextMenu: (id, x, y) => openContextMenu(id, x, y),
    onGroupContextMenu: (ids, x, y) => openGroupMenu(ids, x, y),
    onMarkerClick: (id, mods) =>
      // Shift adds or takes away like Ctrl: no range on the map (tz.md, § 4.5).
      select(mods.ctrl || mods.shift ? clickSelect(sel, id, { ctrl: true, shift: false }, order) : single(id)),
    // Only the marker's photo moves (tz.md, § 4.7, since 0.45.0): so one photo can be taken out
    // of the fan of a group. The marker of one of several selected photos: all selected photos
    // with coordinates go to the point; those without coordinates are not touched.
    onMarkerMoved: async (id, to) => {
      if (!folder?.photos[id]?.coords) return
      if (sel.ids.has(id) && sel.ids.size > 1) {
        await setCoords([...sel.ids].filter((i) => folder?.photos[i]?.coords), to)
        return
      }
      await setCoords([id], to)
    },
    // A group dragged as a marker (tz.md, § 4.7): its photos are shifted together. All of them
    // among more selected photos: all the selected ones go to the point, as with a marker.
    onGroupMoved: async (ids, from, to) => {
      if (sel.ids.size > ids.length && ids.every((id) => sel.ids.has(id))) {
        await setCoords([...sel.ids].filter((i) => folder?.photos[i]?.coords), to)
        return
      }
      await setCoords(ids, to, undefined, undefined, from)
    },
    // A rectangle on the map selects the photos inside it instead of the old selection (§ 4.4.3);
    // the current one is the first of them in the strip. An empty rectangle changes nothing.
    onBoxSelect: (ids) => {
      const inside = order.filter((id) => ids.includes(id))
      if (!inside.length) return
      select({ ids: new Set(inside), current: inside[0]!, anchor: inside[0]! })
    },
    // Onto a track line: each photo to its place by its time, if some have one there (tz.md,
    // § 3.9.7); elsewhere all go to the point of the drop (§ 4.5).
    onDropPhotos: (ids, at, px, shift) => {
      // With Shift onto a track line: where one really was — the clock of the camera (§ 3.9.8).
      if (shift && tracks.trackAt(px) !== null) {
        void shiftDrop(ids, px)
        return
      }
      const track = dropTrack(ids, px)
      if (track !== null) void dropOnTrack(ids, track)
      else void setCoords(ids, at)
    },
    onDragOverMap: (px) => tracks.markDropTarget(px && dragged ? dropTrack(dragged, px) : null),
    dragged: () => dragged,
    onViewChanged: () => reportView(),
    // Only the current photo, alone, snaps to its place on a track (tz.md, § 3.9.7).
    snapPoint: (ids) => {
      const alone = ids.length === 1 && ids[0] === sel.current
      return alone ? tracks.hint : null
    },
    // The mark and the favourite places (tz.md, § 5.3): the search box keeps them.
    onPlaceMenu: (kind, x, y, at, index) => places.menu(kind, x, y, at, index),
    onFavoriteMoved: (index, to) => places.favoriteMoved(index, to),
    // Alt+drag (tz.md, § 4.21): the selected photos with coordinates get the point of what was shot
    // (main picks them); the handle at the end of the sector — the current photo only.
    // One photo gets the direction: the current one — only its sector is seen (§ 4.21, author's decision 2026-12-02).
    onTarget: (ids, target) => {
      const one = ids ?? (sel.current === null ? [] : [sel.current])
      if (one.length) void window.geophotos.setDirection({ ids: one, target })
    },
    // The marker's photo becomes current and the only one selected, as a click (§ 4.21).
    onAimPhoto: (id) => select(single(id), false),
    onJump: () => jumpFrom()
  })
  // A move of the map that starts while a jump is expected is the jump (§ 4.23).
  map.leaflet.on('movestart', () => {
    if (!expected) return
    visited.jumped(expected.place, expected.streak)
    expected = null
  })
  // Alt released after Alt+drag on the map must not open the menu bar (§ 4.21); a new press of
  // Alt starts afresh.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Alt' && !e.repeat) map.takeAltRelease()
  }, true)
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.key === 'Alt' && map.takeAltRelease()) e.preventDefault()
    },
    true
  )
  const strip = new Strip(byId('strip'), t, {
    saving: () => saving,
    onClick: (id, mods) => select(clickSelect(sel, id, mods, order, isTrackId)),
    // Double click: show the photo on the map (from the photo view, back to the map first).
    onDoubleClick: (id) => {
      if (sel.current !== id || sel.ids.size !== 1) select(single(id))
      showOnMap()
    },
    onContextMenu: (id, x, y) => openContextMenu(id, x, y),
    onZoom: (dir) => zoomGrid(dir),
    onDragStart: (id) => {
      dragGrab = id
      beforeDrag = sel
      const next = dragSelection(sel, id)
      if (next.ids !== sel.ids || next.current !== sel.current) select(next, false)
      dragged = [...next.ids].sort((a, b) => a - b)
      // Where those without coordinates would go on the tracks by their times (tz.md, § 3.9.7).
      const zoned = tracks.zoned()
      tracks.showDragPlaces(
        dragged.flatMap((i) => {
          const p = folder?.photos[i]
          const place = p && !p.track && !p.coords ? placeOnTracks(p, zoned) : null
          return place ? [place.at] : []
        })
      )
      return dragged
    },
    onDragEnd: () => {
      dragged = null
      tracks.showDragPlaces([])
      tracks.markDropTarget(null)
    },
    // The hand shook on a click (tz.md, § 4.5): the click it was, with the selection before it.
    // The drag start already made the photo current without moving the map, so the map would not
    // follow it now: it is brought into view here, as after a plain click.
    onDragClick: (id, mods) => {
      select(clickSelect(beforeDrag ?? sel, id, mods, order, isTrackId))
      if (view === 'map') map.revealCurrent()
    },
    onDropOnPhoto: (ids, coords) => void setCoords(ids, coords),
    onShiftDropOnPhoto: (ids, grab, target) => void shiftDropOnPhoto(ids, grab, target),
    dragged: () => dragged,
    canDropOnTrack: (ids, track) => ids.some((id) => placeOn(id, track) !== null),
    // Each photo to its place on the track by its time (tz.md, § 3.9.7); coordinates are
    // replaced; photos with no place there do not change, silently.
    // The track view: the photo under the mouse stands out on the track and the profile (§ 3.9.6).
    onHover: (id) => {
      if (!summary.visible) return
      const t = id === null ? undefined : trackPhotos.get(id)
      tracks.markPhoto(t === undefined ? null : id)
      summary.markTime(t ?? null)
    },
    onDropOnTrack: (ids, track) => void dropOnTrack(ids, track)
  })
  const tracks = new TrackLayer(map.leaflet, init.tracks, t, {
    onClick: (id) => {
      if (view === 'map') select(single(id))
    }
  })
  const summary = new TrackSummaryView(byId('map'), t, (p, color) => tracks.showProbe(p, color))
  // «Assign Selected Photos» in the place menu (tz.md, §§ 4.4.2, 5.3): tracks are not assigned.
  const places = addSearchBox(map, t, init.places, init.favorites, {
    can: () => !!folder && !saving && [...sel.ids].some((id) => !isTrackId(id)),
    to: (at) => void setCoords([...sel.ids].filter((id) => !isTrackId(id)), at)
  })
  const viewer = new PhotoView(byId('viewer'), t, (id) => void window.geophotos.openInPlayer(id), init.videoSound, (sound) =>
    window.geophotos.action({ type: 'videoSound', sound })
  )
  // The samples of the map in the help have its colours (the first track colour for a track).
  const help = new HelpView(t, {
    marker: init.map.markers.color,
    selected: init.map.markers.selectedColor,
    track: init.tracks.colors[0] ?? '#2979FF',
    pinSize: init.map.markers.size
  })
  // The easter eggs (tz.md, § 4.24): found only on the working map, never while a photo is dragged.
  const eggs = new EggView(map.leaflet, init.eggs, t, init.map.thumbSize, mapMode === 'thumbs', {
    busy: () => dragged !== null,
    mapShown: () => view === 'map' && !grid && !summary.visible && !help.visible && !about.visible,
    onFound: (id) => window.geophotos.action({ type: 'eggFound', id })
  })
  const about = new AboutView(t, init.dateLocale, eggs, (id) => {
    toMap()
    jumpFrom()
    eggs.goTo(id)
  })
  // Help and About are modal (tz.md, § 4.9): main greys the menu bar while one is open, however
  // it was opened or closed (menu, keys, cross, click outside). False at start: after a reload of
  // the window main must not keep the menu locked.
  let modal = false
  window.geophotos.reportModal(false)
  new MutationObserver(() => {
    const open = help.visible || about.visible
    if (open === modal) return
    modal = open
    window.geophotos.reportModal(open)
  }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'] })
  new ResizeObserver(() => map.invalidateSize()).observe(byId('map'))
  // The side buttons of the mouse: back and forward through places, as Alt+← / Alt+→ (tz.md, § 4.23).
  window.addEventListener('mouseup', (e) => {
    if (e.button !== 3 && e.button !== 4) return
    e.preventDefault()
    if (help.visible || about.visible || eggs.cardVisible) return
    goToPlace(e.button === 3 ? 'back' : 'forward')
  })

  // Keys that work wherever the focus is, except text fields (tz.md, §§ 4.4, 4.4.1):
  // ← → Home End move the selection, Ctrl+A selects all. Captured before Leaflet and the strip,
  // so neither pans nor scrolls on arrows.
  window.addEventListener(
    'keydown',
    (e) => {
      // Saving waits for addresses and altitudes (tz.md, § 5.5, 0.49.0): Esc cancels the saving.
      if (saveWaiting && e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        window.geophotos.action({ type: 'cancelSaveWait' })
        return
      }
      // The card of an easter egg is on top of everything (tz.md, § 4.24): Esc or Enter closes it.
      if (eggs.cardVisible) {
        e.preventDefault()
        e.stopPropagation()
        if (e.key === 'Escape' || e.key === 'Enter') eggs.closeCard()
        return
      }
      // Ctrl+F from anywhere (tz.md, § 5.3): Help and About close, a text field is left; only the
      // search field itself keeps what is being typed there. By the physical key.
      if (e.code === 'KeyF' && (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        help.hide()
        about.hide()
        findPlace()
        return
      }
      // Help and About are on top: Esc closes them, other keys do nothing behind them.
      if (help.visible || about.visible) {
        // Alt+F4 still closes the program.
        if (e.altKey && e.key === 'F4') return
        if (e.key === 'Escape') {
          help.hide()
          about.hide()
        }
        // The menu bar is unavailable meanwhile (tz.md, § 4.9), so F1 is handled here.
        if (e.key === 'F1' && !e.repeat) {
          about.hide()
          help.toggle()
        }
        // The keys of a page scroll the help: the program behind does not get them.
        if (help.visible) help.scrollByKey(e.key)
        e.preventDefault()
        e.stopPropagation()
        return
      }
      // Ctrl+1…9: the favourite place with this number (tz.md, § 5.3), also from a text field.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && /^Digit[1-9]$/.test(e.code)) {
        e.preventDefault()
        e.stopPropagation()
        const n = Number(e.code.slice(5))
        if (!e.repeat && places.hasFavorite(n)) {
          toMap()
          places.goFavorite(n)
        }
        return
      }
      // Alt+← / Alt+→: back and forward through places (tz.md, § 4.23), also from the search field.
      if (e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault()
        e.stopPropagation()
        goToPlace(e.key === 'ArrowLeft' ? 'back' : 'forward')
        return
      }
      if (isTextInput(e.target)) return
      // A video in full screen (tz.md, § 4.14): Esc leaves the full screen first.
      if (e.key === 'Escape' && document.fullscreenElement) {
        e.preventDefault()
        e.stopPropagation()
        void document.exitFullscreen()
        return
      }
      // Esc leaves the grid (tz.md, § 4.17), also from the photo view opened in it.
      if (e.key === 'Escape' && grid) {
        e.preventDefault()
        e.stopPropagation()
        leaveGrid()
        return
      }
      // Esc leaves the view of a photo, video or track for the map, as Space (tz.md, § 4.14),
      // zoomed or not.
      if (e.key === 'Escape' && view === 'photo') {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat && folder) toggleView()
        return
      }
      // Esc on the map takes away the found place's mark (tz.md, § 5.3); it goes to the history.
      if (e.key === 'Escape' && view === 'map' && map.currentPlace()) {
        e.preventDefault()
        e.stopPropagation()
        map.clearPlace()
        return
      }
      // The context menu from the keyboard (tz.md, § 4.19).
      if ((e.key === 'ContextMenu' && !e.ctrlKey && !e.altKey) || (e.key === 'F10' && e.shiftKey && !e.ctrlKey && !e.altKey)) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) contextMenuFromKeyboard()
        return
      }
      // Ctrl + «+» / «−» / 0: the size of the thumbnails in the grid or the strip (§§ 4.17, 4.1);
      // by the physical keys.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && folder) {
        const dir = e.code === 'Equal' || e.code === 'NumpadAdd' ? 1 : e.code === 'Minus' || e.code === 'NumpadSubtract' ? -1 : e.code === 'Digit0' || e.code === 'Numpad0' ? 0 : null
        if (dir !== null) {
          e.preventDefault()
          e.stopPropagation()
          zoomGrid(dir)
          return
        }
      }
      // G: the grid of thumbnails, by the physical key (also «П» in the Russian layout).
      if (e.code === 'KeyG' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) toggleGrid()
        return
      }
      // Space switches map / photo; it must not press a focused button.
      if (e.key === ' ' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat && folder) toggleView()
        return
      }
      // C: show the current photo on the map. By the physical key, so it also works in the
      // Russian layout («С»); Ctrl+C and other combinations are left alone.
      if (e.code === 'KeyC' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) showOnMap()
        return
      }
      // F: the next filter of the strip (tz.md, § 4.9), by the physical key (also «А» in the Russian layout).
      if (e.code === 'KeyF' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat && folder) setFilter(nextFilter(folder.photos, filter))
        return
      }
      // T: markers / thumbnails on the map, by the physical key (also «Е» in the Russian layout).
      if (e.code === 'KeyT' && !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) toggleThumbnails()
        return
      }
      // Del (tz.md, § 6.6): the selected photos or track leave the strip (main asks first if
      // some have unsaved changes). Ctrl+Del: the selected photos lose their coordinates (and
      // address, altitude) until Save.
      if (e.key === 'Delete' && !e.altKey && !e.metaKey && !e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        if (e.repeat) return
        if (e.ctrlKey) clearCoords()
        else removeFromStrip()
        return
      }
      // Ctrl+Z — undo, Ctrl+Y and Ctrl+Shift+Z — redo the last change of coordinates (tz.md, § 6.6);
      // by the physical keys (any layout). Text fields keep their own: they returned above.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.code === 'KeyZ' || e.code === 'KeyY')) {
        e.preventDefault()
        e.stopPropagation()
        window.geophotos.action({ type: e.code === 'KeyZ' && !e.shiftKey ? 'undo' : 'redo' })
        return
      }
      // Ctrl+C / Ctrl+V of coordinates, by the physical key (any layout). Text fields keep
      // their own copy and paste: they returned above.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.code === 'KeyC' || e.code === 'KeyV')) {
        e.preventDefault()
        e.stopPropagation()
        if (!e.repeat) {
          if (e.code === 'KeyC') copyCoords()
          else void pasteCoords()
        }
        return
      }
      // Ctrl+A — all the photos shown; by the physical key, as the others, so also in the Russian
      // layout («Ф»): by the letter it fell through to the page's own select-all of its text.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === 'KeyA') {
        e.preventDefault()
        selectAllShown()
        return
      }
      // «+» / «−» (also of the number pad): the map zooms whatever has the focus, not only the map
      // itself (tz.md, § 4.4.1); in the photo view — the photo (§ 4.14.1); in the grid — nothing.
      if (!e.ctrlKey && !e.altKey && !e.metaKey && ['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract'].includes(e.code)) {
        e.preventDefault()
        e.stopPropagation()
        const dir = e.code === 'Equal' || e.code === 'NumpadAdd' ? 1 : -1
        if (viewer.zoomable) viewer.zoomStep(dir)
        else if (!grid && view === 'map') {
          if (dir > 0) map.leaflet.zoomIn()
          else map.leaflet.zoomOut()
        }
        return
      }
      // Ctrl + arrows: the map moves (tz.md, § 4.4.1); in the photo view — the zoomed photo
      // (§ 4.14.1); in the grid — nothing.
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.startsWith('Arrow')) {
        e.preventDefault()
        e.stopPropagation()
        const dx = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0
        const dy = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
        if (viewer.zoomable) viewer.panStep(dx, dy)
        else if (!grid && view === 'map') map.panStep(dx, dy)
        return
      }
      if (e.ctrlKey || e.altKey || e.metaKey) return
      if (!isNavKey(e.key)) return
      // Taken also when they do nothing: the map must not pan on arrows, the strip must not scroll
      // on PageUp / PageDown by itself.
      e.preventDefault()
      e.stopPropagation()
      // How far ↑ ↓ go (tz.md, §§ 4.4.1, 4.17): a row in the grid, elsewhere one photo, as ← →.
      const row = grid && view !== 'photo' ? strip.columns() : 1
      const next = navigateShown(e.key, sel.current, order, row, strip.pageSize())
      if (next === null) return
      // Shift: from the anchor to the new current one, as Shift+click (tz.md, § 4.4.1).
      if (e.shiftKey) select(clickSelect(sel.anchor === null ? { ...sel, anchor: sel.current } : sel, next, { ctrl: false, shift: true }, order, isTrackId), true, 'arrows')
      else if (next !== sel.current || sel.ids.size !== 1) select(single(next), true, 'arrows')
    },
    true
  )

  // A button activates on Space release: that is taken by the view switch above.
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.key === ' ' && !isTextInput(e.target)) e.preventDefault()
    },
    true
  )

  window.geophotos.onCommand((cmd) => {
    if (cmd.type === 'copyCoords') {
      copyCoords()
    } else if (cmd.type === 'pasteCoords') {
      void pasteCoords()
    } else if (cmd.type === 'clearCoords') {
      clearCoords()
    } else if (cmd.type === 'removeFromStrip') {
      removeFromStrip()
    } else if (cmd.type === 'selectAll') {
      selectAllShown()
    } else if (cmd.type === 'toggleView') {
      if (folder) toggleView()
    } else if (cmd.type === 'showOnMap') {
      showOnMap()
    } else if (cmd.type === 'setDirection') {
      // From the grid or the photo view: the map first (tz.md, § 4.21).
      const id = sel.current
      // One photo selected (§ 4.21): the menus offer the item only then.
      if (id === null || sel.ids.size !== 1 || saving || !folder?.photos[id]?.coords) return
      if (grid) leaveGrid()
      if (view === 'photo') toggleView()
      // The marker off the map's edge: the map pans to it first, the zoom stays (§ 4.21, 0.51.0).
      const at = folder.photos[id]!.coords!
      map.reveal(at)
      note(t('aim.hint'))
      map.startAim(id, () => note(''))
    } else if (cmd.type === 'toggleThumbnails') {
      toggleThumbnails()
    } else if (cmd.type === 'showPhotos') {
      // After Undo / Redo: the photos of the step are selected (shown ones), the note says what.
      const ids = order.filter((id) => cmd.ids.includes(id))
      if (ids.length) select({ ids: new Set(ids), current: ids[0]!, anchor: ids[0]! })
      shortNote(cmd.note)
    } else if (cmd.type === 'toggleGrid') {
      toggleGrid()
    } else if (cmd.type === 'setStripPosition') {
      setStripPosition(cmd.position)
    } else if (cmd.type === 'nextFilter') {
      setFilter(nextFilter(folder?.photos ?? [], filter))
    } else if (cmd.type === 'toggleHelp') {
      about.hide()
      help.toggle()
    } else if (cmd.type === 'showAbout') {
      help.hide()
      void about.show()
    } else if (cmd.type === 'findPlace') {
      findPlace()
    } else if (cmd.type === 'placeCommand') {
      places.command(cmd.item)
    } else if (cmd.type === 'setFavorites') {
      places.setFavorites(cmd.favorites)
      shortNote(cmd.note)
    }
  })

  window.geophotos.onFolderLoading(({ folder: path, adding }) => {
    // Files being added (tz.md, § 3.1): the strip stays as it is meanwhile.
    if (adding) return note(t('status.adding'))
    strip.clear()
    note('')
    statusPhoto.textContent = t('status.loading', { folder: path })
  })

  window.geophotos.onFolderLoaded((data) => {
    if (statusNote.textContent === t('status.adding')) note('')
    // Everything taken off the strip, no folder: nothing is open.
    folder = data.folder || data.photos.length ? data : null
    // Nothing open: no grid either.
    if (!folder && grid) leaveGrid()
    // Refresh keeps the selection and the filter (tz.md, § 3.8); any other opening starts afresh,
    // and so does the history of places (§ 4.23); added files keep it.
    const keep = data.keep
    if (!keep && !data.show) visited.clear()
    expected = null
    loadingFolder = true
    const cur = keep ? (data.selected ?? keep.ids.at(-1) ?? null) : null
    sel = keep && cur !== null ? { ids: new Set(keep.ids.length ? keep.ids : [cur]), current: cur, anchor: cur } : EMPTY_SELECTION
    filter = keep?.filter ?? 'all'
    strip.setPhotos(data)
    // The folder of the last run or a refresh: the map stays where it was (tz.md, §§ 7.1, 3.8);
    // added files: the map shows them (§ 3.1). The tracks count too (§ 3.9.5): they come from
    // main a moment later, so the map is fitted then.
    leaveTrackView()
    // Another folder opened: the mark goes (tz.md, § 5.3); Refresh and added files keep it.
    if (!data.keep && !data.show) map.clearPlace()
    map.setPhotos(data.photos, data.generation, false)
    applyFilter()
    const fitAll = !data.restored && !data.show
    const show = data.show
    tracksReady = tracks.setTracks(data.photos, data.generation)
    void tracksReady.then(() => {
      if (folder !== data) return
      loadingFolder = true
      if (fitAll) map.fitMarkers(tracks.bounds())
      else if (show) {
        const added = show.filter(isTrackId)
        const b = added.reduce<L.LatLngBounds | null>((acc, id) => {
          const tb = tracks.bounds(id)
          return tb ? (acc ? acc.extend(tb) : tb) : acc
        }, null)
        map.fitPhotos(show, b)
      }
      tracks.setCurrent(sel.current !== null && isTrackId(sel.current) ? sel.current : null)
      showHint()
      // The track view of the current track, if it is on (the window was waiting for its data).
      if (view === 'photo') showPhoto()
      loadingFolder = false
    })
    if (keep && sel.current !== null) select(sel)
    // The photo chosen in the dialog or dropped onto the window becomes selected (tz.md, § 3.1).
    // Otherwise the first photo already is (a photo is always selected, § 4.4).
    else if (data.selected !== null) select(single(data.selected))
    // …and the strip scrolls back to where it was.
    if (data.restored) strip.scroll = lastScroll = data.restored.scroll
    reportView()
    loadingFolder = false
  })

  window.geophotos.onPhotosChanged(({ generation, photos }) => {
    if (!folder || folder.generation !== generation) return
    for (const p of photos) folder.photos[p.id] = p
    strip.updatePhotos(photos)
    map.updatePhotos(photos)
    // A placed photo loses its mark on the track; one that lost its coordinates gets it.
    showHint()
    // The filter is live: a saved photo leaves "modified", a placed one joins "with coordinates".
    applyFilter()
    showStatus()
    // A found address shows in the photo view at once.
    showPhoto()
  })

  // Addresses and altitudes still to find (tz.md, §§ 5.5, 5.6): how many points, about how long.
  window.geophotos.onQueueState((q) => {
    const list = [
      ...(q.address ? [t('queue.addresses', { count: q.address })] : []),
      ...(q.altitude ? [t('queue.altitudes', { count: q.altitude })] : [])
    ].join(', ')
    statusQueue.textContent = list ? t('queue.left', { list, time: formatDuration(q.seconds, t) }) : ''
  })

  // Saving (tz.md, § 6.8): n of N over the window; the window waits until it ends.
  let progressTimer: number | undefined
  /** Saving waits for addresses and altitudes: Esc cancels it (§ 5.5, 0.49.0). */
  let saveWaiting = false
  window.geophotos.onSaveState((s) => {
    // A video in the photo view stops while files are written (§ 4.14); waiting writes nothing.
    if (s.phase !== 'waiting') viewer.hold(s.phase === 'progress' || s.phase === 'utility')
    // Saving waits for the addresses and altitudes (§§ 5.5, 5.6): the overlay says how many are left.
    if (s.phase === 'waiting') {
      progressText.textContent = t('save.waiting', { count: s.left })
      progress.hidden = s.left === 0
      saveWaiting = s.left > 0
      return
    }
    // Esc stopped the wait (§ 5.5, 0.49.0): nothing was saved.
    if (s.phase === 'cancelled') {
      saveWaiting = false
      progress.hidden = true
      note(t('save.cancelled'))
      return
    }
    saveWaiting = false
    // Tools → Utilities (tz.md, § 6.10): the same overlay; edits wait until the files are written.
    if (s.phase === 'utility') {
      saving = true
      progressText.textContent = s.text
      progress.hidden = false
      return
    }
    if (s.phase === 'utilityDone') {
      saving = false
      progress.hidden = true
      note(s.text)
      return
    }
    if (s.phase === 'progress') {
      saving = true
      progressText.textContent = t('save.progress', { done: s.done, total: s.total })
      // Short saves do not flash the overlay.
      if (progressTimer === undefined && progress.hidden) {
        progressTimer = window.setTimeout(() => (progress.hidden = false), 300)
      }
      return
    }
    saving = false
    window.clearTimeout(progressTimer)
    progressTimer = undefined
    progress.hidden = true
    note(s.failed ? t('save.doneFailed', { saved: s.saved, failed: s.failed }) : t('save.done', { saved: s.saved }))
  })

  // Dropping from Explorer (tz.md, § 3.1): a folder opens, files are added to the strip; photos
  // dragged inside the window are handled by the map and the strip; anything else is ignored
  // (and never navigates the window).
  document.addEventListener('dragover', (e) => {
    const types = e.dataTransfer?.types ?? []
    if (types.includes(PHOTO_DRAG_TYPE)) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = types.includes('Files') ? 'copy' : 'none'
  })
  document.addEventListener('drop', (e) => {
    e.preventDefault()
    if (dragged) return
    const paths = [...(e.dataTransfer?.files ?? [])].map((f) => window.geophotos.pathForFile(f)).filter((p) => p !== '')
    if (paths.length) void window.geophotos.openPaths(paths)
  })

  byId('strip').addEventListener('scroll', reportView, { passive: true })

  // The start screen (tz.md, § 4.18): when nothing is open, over the map — Open Folder…, the
  // recent folders, a hint about dropping.
  const start = byId('start')
  let recent = init.recent
  // A folder is being opened (at start, from the last session or the launch parameters, or later):
  // the start screen waits — it would only flash before the folder comes.
  const showStart = (): void => {
    start.hidden = !!folder || opening
    if (start.hidden) return
    const open = document.createElement('button')
    open.type = 'button'
    open.className = 'start-open'
    open.textContent = t('start.open')
    open.addEventListener('click', () => window.geophotos.action({ type: 'openFolder' }))
    const parts: HTMLElement[] = [open]
    if (recent.length) {
      const title = document.createElement('div')
      title.className = 'start-title'
      title.textContent = t('start.recent')
      const list = document.createElement('div')
      list.className = 'start-recent'
      for (const path of recent) {
        const b = document.createElement('button')
        b.type = 'button'
        b.textContent = path
        b.title = path
        b.addEventListener('click', () => window.geophotos.action({ type: 'openRecent', folder: path }))
        list.append(b)
      }
      parts.push(title, list)
    }
    const hint = document.createElement('div')
    hint.className = 'start-hint'
    hint.textContent = t('start.hint')
    parts.push(hint)
    const box = document.createElement('div')
    box.className = 'start-box'
    box.append(...parts)
    start.replaceChildren(box)
  }
  window.geophotos.onRecent((list) => {
    recent = list
    showStart()
  })
  window.geophotos.onFolderLoading(() => {
    opening = true
    showStart()
  })
  window.geophotos.onFolderLoaded(() => {
    opening = false
    showStart()
  })
  window.geophotos.onIdle(() => {
    opening = false
    showStart()
    showStatus()
  })
  showStart()

  // The edge between the map and the strip (tz.md, § 4.1): dragged, it makes the strip — and its
  // thumbnails — larger or smaller; the size is kept when the mouse is let go.
  const edge = byId('strip-edge')
  edge.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    edge.setPointerCapture(e.pointerId)
    const work = byId('work').getBoundingClientRect()
    const move = (ev: PointerEvent): void => {
      const room = stripPosition === 'left' ? ev.clientX - work.left : work.bottom - ev.clientY
      setStripThumb(room - 28, false)
    }
    const up = (): void => {
      edge.removeEventListener('pointermove', move)
      edge.removeEventListener('pointerup', up)
      edge.removeEventListener('pointercancel', up)
      setStripThumb(stripThumb, true)
    }
    edge.addEventListener('pointermove', move)
    edge.addEventListener('pointerup', up)
    edge.addEventListener('pointercancel', up)
  })

  applyLayout()
  showStatus()
  showCounts()
  // The View menu shows the mode of the map from the start, also without a folder.
  reportState()
  reportView()
}

void start()
