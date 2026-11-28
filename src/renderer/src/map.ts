import L from './leaflet-global'
import 'leaflet.markercluster'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import { thumbUrl, type InitData } from '@shared/ipc'
import { type LatLon, type Photo } from '@shared/photo'
import type { Place } from '@shared/search'
import type { MarkerStyle } from '@shared/settings'
import { FILE_SVG } from './icons'

/** Pin with a white dot; the tip is at the bottom centre (viewBox 24×34). */
/** A colour made darker (0–1 of its brightness kept): the outline and the dot of a pin. */
function darker(hex: string, keep = 0.62): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return hex
  const n = parseInt(m[1]!, 16)
  const c = (shift: number): string => Math.round(((n >> shift) & 255) * keep).toString(16).padStart(2, '0')
  return `#${c(16)}${c(8)}${c(0)}`
}

/**
 * A pin as in Google Maps (tz.md, п. 4.8.1): the colour with a thin darker outline and a darker
 * dot in its head.
 */
function pinSvg(fill: string): string {
  const dark = darker(fill)
  return (
    '<svg viewBox="0 0 24 34" width="100%" height="100%" aria-hidden="true">' +
    `<path d="M12 1.5C6.2 1.5 1.8 5.9 1.8 11.5c0 7.6 10.2 20.8 10.2 20.8s10.2-13.2 10.2-20.8C22.2 5.9 17.8 1.5 12 1.5z" fill="${fill}" stroke="${dark}" stroke-width="1.3"/>` +
    `<circle cx="12" cy="11.5" r="3.9" fill="${dark}"/></svg>`
  )
}

/** The selected pin differs only by color, not by size (tz.md, п. 4.8.1). */
function pinIcon(style: MarkerStyle, selected: boolean, scale = 1): L.DivIcon {
  const h = Math.round(style.size * scale)
  const w = Math.round((h * 24) / 34)
  return L.divIcon({
    className: selected ? 'photo-pin selected' : 'photo-pin',
    html: pinSvg(selected ? style.selectedColor : style.color),
    iconSize: [w, h],
    iconAnchor: [w / 2, h],
    // The thumbnail on hover sits right above the pin (tz.md, п. 4.8.2).
    tooltipAnchor: [0, -h]
  })
}

/**
 * A photo's thumbnail standing on its point (tz.md, п. 4.8.3): a frame with the picture and a tail
 * whose tip is the point. The icon element has no size: the content sits above it, so any
 * proportions of the picture keep the tip on the point. A group shows its count in the corner.
 */
function thumbIcon(src: string, size: number, selected: boolean, count?: number): L.DivIcon {
  const badge = count === undefined ? '' : `<span class="pt-count">${count}</span>`
  return L.divIcon({
    className: `photo-thumb${count === undefined ? '' : ' photo-group'}${selected ? ' selected' : ''}`,
    html:
      `<div class="pt" style="--thumb-size:${size}px"><div class="pt-frame">` +
      `<img src="${src}" alt="" draggable="false"></div><div class="pt-tail"></div>${badge}</div>`,
    iconSize: null as unknown as L.PointExpression,
    iconAnchor: [0, 0]
  })
}

/** Mark of a found place (tz.md, п. 5.3): a ring, unlike the photo pins. */
function placeIcon(color: string): L.DivIcon {
  return L.divIcon({ className: 'place-mark', html: `<div style="--mark:${color}"></div>`, iconSize: [26, 26], iconAnchor: [13, 13] })
}

/** A favourite place (tz.md, п. 5.3): a yellow disc with a white star, unlike the photo pins. */
const FAVORITE_ICON = L.divIcon({
  className: 'favorite-mark',
  html:
    '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#F9AB00" stroke="#fff" stroke-width="1.6"/>' +
    '<path d="M12 5.6l1.9 3.9 4.3.6-3.1 3 .7 4.3L12 15.4l-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill="#fff"/></svg>',
  iconSize: [22, 22],
  iconAnchor: [11, 11]
})

/** The name of a mark on hover: the place's name, or its coordinates when it has none. */
function markLabel(p: Place): HTMLElement {
  // As text: a string given to Leaflet is HTML, and the name comes from the search service.
  const label = document.createElement('span')
  label.textContent = p.name || `${p.lat.toFixed(6)}, ${p.lon.toFixed(6)}`
  return label
}

/** A drop this close to the place mark (px) lands exactly on it. */
const SNAP_PX = 24

/**
 * The mark and the favourite places stand above the photo markers and thumbnails (tz.md, п. 5.3):
 * Leaflet orders markers by their screen height plus the offset; the current photo has 20000.
 */
const MARK_Z = 60000
const FAVORITE_Z = 50000

/** Internal parts of Leaflet.markercluster used to find the group a marker is hidden in. */
interface ClusterNode {
  _zoom: number
  __parent?: ClusterNode
  _icon?: HTMLElement | null
  getLatLng(): L.LatLng
}

export interface MapHandlers {
  onMarkerClick(photoId: number, mods: { ctrl: boolean; shift: boolean }): void
  /** A right click on the marker of a photo (not of a group): its context menu (tz.md, п. 4.19). */
  onMarkerContextMenu(photoId: number, x: number, y: number): void
  /** A marker was dragged to a new point: all photos at its old point move there (п. 4.7). */
  onMarkerMoved(photoId: number, to: LatLon): Promise<void>
  /** Photos dragged from the strip were dropped onto the map (п. 4.5); `px` — the drop point on the map. */
  onDropPhotos(ids: number[], at: LatLon, px: L.Point): void
  /**
   * Double click on the map (not on a photo marker or group, п. 4.4.2). True if it was used
   * (the current photo got the point); otherwise the map zooms in as usual.
   */
  onMapDoubleClick(at: LatLon): boolean
  /** The photos being dragged from the strip right now, or null. */
  dragged(): number[] | null
  /** The map moved or zoomed, or another tile source was chosen (kept for the next run). */
  onViewChanged(): void
  /** Ctrl+drag on the map drew a rectangle: the photos with markers inside it (п. 4.4.3). */
  onBoxSelect(ids: number[]): void
  /**
   * The point a drop snaps to (the place of the current photo on a track, п. 3.9.7) for these
   * dropped photos (null — a double click for the current photo); null — none.
   */
  snapPoint(ids: number[] | null): LatLon | null
  /** Photos dragged over the map: the point under the mouse (container px); null — they left it. */
  onDragOverMap(px: L.Point | null): void
  /**
   * A right click on the mark or on a favourite place (`index` in the favourites), or on the empty
   * map, which puts the mark there first (tz.md, п. 5.3): its menu at this point of the window.
   */
  onPlaceMenu(kind: 'mark' | 'favorite', x: number, y: number, at: LatLon, index: number): void
  /** A favourite place was dragged to a new point (п. 5.3). */
  onFavoriteMoved(index: number, to: LatLon): void
  /** Alt+drag from the current photo ended (tz.md, п. 4.21): its direction, whole degrees from true north. */
  onDirection(deg: number): void
  /** Alt+press on a photo's marker (п. 4.21): it becomes the current photo; the selection stays if it is in it. */
  onAimPhoto(id: number): void
}

/**
 * The map: tile sources with a switcher, photo markers grouped into clusters (tz.md, пп. 5.1, 4.8),
 * the selected photos shown on it (п. 4.4.2), editing by dragging (пп. 4.5, 4.7) and the mark of
 * a found place (п. 5.3).
 */
export class MapView {
  private readonly map: L.Map
  private readonly cluster: L.MarkerClusterGroup
  /** Key of the tile source shown. */
  private source = ''
  private readonly style: MarkerStyle
  private readonly icon: L.DivIcon
  private readonly selectedIcon: L.DivIcon
  /** The current photo: blue and a quarter larger, so it stands out among the selected. */
  private readonly currentIcon: L.DivIcon
  private photos: Photo[] = []
  /** Generation of the open folder, part of thumbnail URLs. */
  private generation = 0
  private readonly hoverSize: number
  /** Zoom from which the direction is shown (settings map.directionZoom, tz.md, п. 4.20). */
  private readonly directionZoom: number
  private readonly thumbSize: number
  /** Thumbnails instead of markers (T, View menu; tz.md, п. 4.8.3). */
  private thumbs = false
  /** The photo of each marker: a group shows its earliest photo. */
  private readonly photoOf = new WeakMap<L.Marker, number>()
  private markers = new Map<number, L.Marker>()
  private selected: ReadonlySet<number> = new Set()
  private current: number | null = null
  private highlighted: HTMLElement[] = []
  private place: L.Marker | null = null
  /** The place the mark stands for (п. 5.3): found, or a point with no name (a right click). */
  private markPlace: Place | null = null
  /** The found place the mark was put for (kept when the mark is dragged); null — a right click put it, or none. */
  private markFound: Place | null = null
  /** Favourite places (п. 5.3), always on the map above the photo markers. */
  private readonly favoriteLayer = L.layerGroup()
  private favorites: Place[] = []
  /** Photos that pass the strip filter (tz.md, п. 4.13); null — all. Others have no marker. */
  private shown: ReadonlySet<number> | null = null
  /** The track view (tz.md, п. 3.9.6): the map is dimmed and still, without photo markers. */
  private still = false
  /** Where the camera of the current photo looked (tz.md, 0.35.0): a sector at its marker. */
  private direction: L.Marker | null = null
  /** Alt+drag going on (tz.md, п. 4.21): the direction aimed so far; null — none. */
  private aim: number | null = null
  /** An Alt+drag happened while Alt was down: its release must not open the menu bar. */
  private aimed = false

  constructor(
    private readonly el: HTMLElement,
    config: InitData['map'],
    private readonly h: MapHandlers
  ) {
    this.style = config.markers
    this.hoverSize = config.hoverThumbSize
    this.directionZoom = config.directionZoom
    this.thumbSize = config.thumbSize
    this.thumbs = config.thumbnails
    this.icon = pinIcon(this.style, false)
    this.selectedIcon = pinIcon(this.style, true)
    this.currentIcon = pinIcon(this.style, true, 1.25)

    // Arrow keys belong to the strip (п. 4.4.1); +/- still zoom. Double click is handled below:
    // it can give the current photo its coordinates instead of zooming (п. 4.4.2).
    this.map = L.map(el, { zoomControl: true, worldCopyJump: true, keyboardPanDelta: 0, doubleClickZoom: false })
    this.map.on('dblclick', (e: L.LeafletMouseEvent) => {
      if (this.still) return
      const at = this.dropPoint(e.originalEvent)
      if (this.h.onMapDoubleClick(at)) {
        this.placedOnMark(at)
        return
      }
      // The same as Leaflet's own double click zoom; Shift zooms out.
      const z = this.map.getZoom()
      const delta = this.map.options.zoomDelta ?? 1
      this.map.setZoomAround(e.containerPoint, e.originalEvent.shiftKey ? z - delta : z + delta)
    })

    const layers: Record<string, L.TileLayer> = {}
    const keys = new Map<L.Layer, string>()
    let first: L.TileLayer | undefined
    let chosen: L.TileLayer | undefined
    // Every source can be chosen at any zoom: beyond its own maximum its tiles are enlarged
    // (tz.md, п. 5.1), so the map can zoom as far as the most detailed source.
    const maxZoom = Math.max(...config.sources.map((s) => s.maxZoom))
    for (const s of config.sources) {
      const layer = L.tileLayer(s.url, {
        subdomains: s.subdomains,
        attribution: s.attribution,
        maxNativeZoom: s.maxZoom,
        maxZoom
      })
      layers[s.name] = layer
      keys.set(layer, s.key)
      first ??= layer
      if (s.key === config.defaultSource) chosen = layer
    }
    const start = chosen ?? first
    start?.addTo(this.map)
    this.source = start ? (keys.get(start) ?? '') : ''
    this.map.on('baselayerchange', (e: L.LayersControlEvent) => {
      this.source = keys.get(e.layer) ?? this.source
      this.h.onViewChanged()
    })
    L.control.layers(layers, undefined, { position: 'topright' }).addTo(this.map)
    L.control.scale({ imperial: false }).addTo(this.map)

    const base = this.style.size
    this.cluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 50,
      // Photos at one point stay grouped until max zoom; a click then fans them out.
      spiderfyOnMaxZoom: true,
      spiderfyDistanceMultiplier: this.fanSpacing(),
      iconCreateFunction: (c) => {
        const n = c.getChildCount()
        if (this.thumbs) {
          // The earliest photo of the group: ids follow the strip, which is in time order.
          const ids = c.getAllChildMarkers().map((m) => this.photoOf.get(m) ?? Infinity)
          return thumbIcon(thumbUrl(this.generation, Math.min(...ids)), this.thumbSize, false, n)
        }
        // One size for all groups (the number tells how many); it grows only for the digits to fit.
        const digits = String(n).length
        const d = Math.round(base * 0.93) + Math.max(0, digits - 2) * 4
        return L.divIcon({
          className: 'photo-cluster',
          html: `<div style="width:${d}px;height:${d}px">${n}</div>`,
          iconSize: [d, d]
        })
      }
    })
    this.map.addLayer(this.cluster)

    // Groups are re-created when the map moves or zooms: mark the selected ones again. The group
    // layer is added when the map gets its first view, so this waits for it too: otherwise it would
    // run before the groups are redrawn, and a far move would lose the mark.
    this.map.whenReady(() => this.map.on('zoomend moveend', () => this.highlightGroups()))
    this.cluster.on('animationend spiderfied unspiderfied', () => this.highlightGroups())
    // The library leaves a fanned-out group half-seen at its point; thumbnails would cover it only
    // in part, so in the thumbnail mode it is hidden until the fan closes (then it is shown again).
    this.cluster.on('spiderfied', (e) => {
      if (this.thumbs) e.cluster.setOpacity(0)
    })

    this.acceptDrops()
    this.boxSelect()
    this.aimDirection()
    this.favoriteLayer.addTo(this.map)
    // A right click on the empty map puts the mark there with its menu (tz.md, п. 5.3). Markers
    // do not pass their clicks on to the map; a track line does — the mark goes there too.
    this.map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      e.originalEvent.preventDefault()
      if (this.still) return
      const ll = e.latlng.wrap()
      this.setMark({ name: '', lat: ll.lat, lon: ll.lng })
      this.markFound = null
      this.h.onPlaceMenu('mark', e.originalEvent.clientX, e.originalEvent.clientY, { lat: ll.lat, lon: ll.lng }, -1)
    })
    // Where the map was at the end of the last run; the first time, the settings' view (п. 7.1).
    const v = config.saved ?? config.initialView
    this.map.setView([v.lat, v.lon], v.zoom)
    this.map.on('moveend', () => this.h.onViewChanged())

    // A thumbnail without a preview becomes a placeholder (load errors do not bubble: capture).
    el.addEventListener(
      'error',
      (e) => {
        const img = e.target
        if (!(img instanceof HTMLImageElement) || !img.parentElement?.classList.contains('pt-frame')) return
        const ph = document.createElement('div')
        ph.className = 'pt-placeholder'
        ph.innerHTML = FILE_SVG
        img.replaceWith(ph)
      },
      true
    )
  }

  /** Markers or thumbnails on the map (tz.md, п. 4.8.3); the view stays. */
  setThumbnails(on: boolean): void {
    if (on === this.thumbs) return
    this.thumbs = on
    // Before clearLayers, which also closes an open fan.
    ;(this.cluster.options as L.MarkerClusterGroupOptions).spiderfyDistanceMultiplier = this.fanSpacing()
    this.cluster.clearLayers()
    this.markers.clear()
    this.highlighted = []
    for (const p of this.photos) {
      const m = this.makeMarker(p)
      if (m) this.markers.set(p.id, m)
    }
    this.cluster.addLayers([...this.markers.values()])
    this.highlightGroups()
  }

  /**
   * How far a fanned-out group spreads its photos: the library's spacing suits pins (about 25 px
   * apart); thumbnails need their width and a gap.
   */
  private fanSpacing(): number {
    return this.thumbs ? (this.thumbSize + 12) / 25 : 1
  }

  /** The look of a photo on the map: a pin, or its thumbnail in the thumbnail mode. */
  private iconFor(id: number, selected: boolean): L.DivIcon {
    if (!this.thumbs) return id === this.current ? this.currentIcon : selected ? this.selectedIcon : this.icon
    // The current photo a quarter larger, as its pin (tz.md, п. 4.8.3).
    const size = id === this.current ? Math.round(this.thumbSize * 1.25) : this.thumbSize
    return thumbIcon(thumbUrl(this.generation, id), size, selected)
  }

  /** Selected photos are drawn over the others, the current one over all (п. 4.4.2). */
  private zFor(id: number): number {
    return id === this.current ? 20000 : this.selected.has(id) ? 10000 : 0
  }

  /** The Leaflet map, for controls placed on it (search box). */
  get leaflet(): L.Map {
    return this.map
  }

  /** Place, zoom and tile source of the map now (kept for the next run, п. 7.1). */
  view(): { lat: number; lon: number; zoom: number; source: string } {
    const c = this.map.getCenter().wrap()
    return { lat: c.lat, lon: c.lng, zoom: this.map.getZoom(), source: this.source }
  }

  /**
   * Markers of photos with coordinates. With `fit` the view shows them all (п. 5.2); without
   * photos with coordinates, or without `fit` (the folder of the last run), the map stays (п. 7.3).
   */
  setPhotos(photos: Photo[], generation: number, fit: boolean): void {
    this.generation = generation
    this.cluster.clearLayers()
    this.markers.clear()
    this.photos = [...photos]
    this.shown = null
    this.selected = new Set()
    this.current = null
    this.highlighted = []
    for (const p of photos) {
      const m = this.makeMarker(p)
      if (m) this.markers.set(p.id, m)
    }
    this.cluster.addLayers([...this.markers.values()])
    if (fit) this.fitMarkers()
  }

  /**
   * Fits the view to the markers shown now: on opening a folder (п. 5.2) and on a click on a
   * filter button (п. 4.13); with `extra` — the tracks too (п. 3.9.5). False (and the view stays)
   * when there is nothing.
   */
  fitMarkers(extra: L.LatLngBounds | null = null): boolean {
    const points = [...this.markers.values()].map((m) => m.getLatLng())
    let b = points.length ? L.latLngBounds(points) : null
    if (extra) b = b ? b.extend(extra) : extra
    if (!b) return false
    this.map.fitBounds(b, { padding: [40, 40], maxZoom: 16 })
    return true
  }

  /**
   * The track view (tz.md, п. 3.9.6): the map is a still, slightly dimmed background — no panning,
   * zooming, photo markers or editing; `false` makes it the working map again.
   */
  setStill(on: boolean): void {
    if (on === this.still) return
    this.still = on
    this.el.classList.toggle('map-still', on)
    const m = this.map
    for (const handler of [m.dragging, m.scrollWheelZoom, m.boxZoom, m.keyboard, m.touchZoom]) {
      if (on) handler.disable()
      else handler.enable()
    }
    if (on) m.removeLayer(this.cluster)
    else m.addLayer(this.cluster)
    if (on) m.removeLayer(this.favoriteLayer)
    else m.addLayer(this.favoriteLayer)
    // The track fills the free room exactly, not only by whole zoom steps; back to whole steps after.
    m.options.zoomSnap = on ? 0.1 : 1
    if (!on) this.highlightGroups()
  }

  /**
   * Fits the view to the markers of some photos (added files, tz.md, п. 3.1) that are shown now.
   * False (and the view stays) when none of them has a marker.
   */
  fitPhotos(ids: readonly number[], extra: L.LatLngBounds | null = null): boolean {
    const points = ids
      .filter((id) => !this.shown || this.shown.has(id))
      .flatMap((id) => {
        const m = this.markers.get(id)
        return m ? [m.getLatLng()] : []
      })
    let b = points.length ? L.latLngBounds(points) : null
    // Added tracks (tz.md, п. 3.9.2).
    if (extra) b = b ? b.extend(extra) : extra
    if (!b) return false
    this.map.fitBounds(b, { padding: [40, 40], maxZoom: 16 })
    return true
  }

  /** Photos with new coordinates: their markers move; the view stays. */
  updatePhotos(changed: Photo[]): void {
    for (const p of changed) {
      this.photos[p.id] = p
      this.refreshMarker(p.id)
    }
    this.highlightGroups()
  }

  private refreshMarker(id: number): void {
    const old = this.markers.get(id)
    if (old) this.cluster.removeLayer(old)
    this.markers.delete(id)
    const p = this.photos[id]
    const m = p ? this.makeMarker(p) : null
    if (!m) return
    this.markers.set(id, m)
    this.cluster.addLayer(m)
  }

  /**
   * The filter of the strip applies to the map too (tz.md, п. 4.13): only the given photos keep
   * their markers. The view does not change.
   */
  setShown(shown: ReadonlySet<number>): void {
    this.shown = shown
    const add: L.Marker[] = []
    const remove: L.Marker[] = []
    for (const p of this.photos) {
      const m = this.markers.get(p.id)
      if (m && !shown.has(p.id)) {
        remove.push(m)
        this.markers.delete(p.id)
      } else if (!m && shown.has(p.id)) {
        const created = this.makeMarker(p)
        if (created) {
          this.markers.set(p.id, created)
          add.push(created)
        }
      }
    }
    if (remove.length) this.cluster.removeLayers(remove)
    if (add.length) this.cluster.addLayers(add)
    this.highlightGroups()
  }

  private makeMarker(p: Photo): L.Marker | null {
    if (!p.coords || (this.shown && !this.shown.has(p.id))) return null
    const m = L.marker(L.latLng(p.coords.lat, p.coords.lon), {
      icon: this.iconFor(p.id, this.selected.has(p.id)),
      zIndexOffset: this.zFor(p.id),
      draggable: true,
      autoPan: true
    })
    this.photoOf.set(m, p.id)
    // The photo's thumbnail over the pin while the mouse is on it, not while it is dragged
    // (п. 4.8.2); thumbnails on the map need none. Made on the first hover and kept: Leaflet
    // asks for the content again on every update.
    if (!this.thumbs) {
      let thumb: HTMLElement | null = null
      m.bindTooltip(() => (thumb ??= this.hoverThumb(p.id, m)), { direction: 'top', className: 'hover-thumb', opacity: 1 })
      m.on('dragstart', () => m.closeTooltip())
    }
    m.on('click', (e: L.LeafletMouseEvent) =>
      this.h.onMarkerClick(p.id, { ctrl: e.originalEvent.ctrlKey, shift: e.originalEvent.shiftKey })
    )
    m.on('contextmenu', (e: L.LeafletMouseEvent) => {
      e.originalEvent.preventDefault()
      this.h.onMarkerContextMenu(p.id, e.originalEvent.clientX, e.originalEvent.clientY)
    })
    m.on('dragend', () => {
      // Let go next to the mark or a favourite place: exactly onto it (tz.md, п. 4.7).
      const snapped = this.snapToPlaces(this.map.latLngToContainerPoint(m.getLatLng()))
      const ll = m.getLatLng().wrap()
      const to = snapped ? L.latLng(snapped.lat, snapped.lon) : ll
      // Whatever main decides, the marker then shows the photo's actual coordinates.
      void this.h.onMarkerMoved(p.id, { lat: to.lat, lon: to.lng }).finally(() => {
        if (this.markers.get(p.id) === m) this.refreshMarker(p.id)
        this.highlightGroups()
      })
      this.placedOnMark(snapped)
    })
    return m
  }

  /**
   * Thumbnail with the file name shown over a hovered marker (tz.md, п. 4.8.2): the strip's
   * thumbnail with its proportions, or a placeholder if the photo has no preview.
   */
  private hoverThumb(id: number, marker: L.Marker): HTMLElement {
    const box = document.createElement('div')
    box.style.setProperty('--hover-size', `${this.hoverSize}px`)
    const img = document.createElement('img')
    img.alt = ''
    img.draggable = false
    // The tooltip is placed by its size: place it again once the image has one.
    img.addEventListener('load', () => marker.getTooltip()?.update(), { once: true })
    img.addEventListener(
      'error',
      () => {
        const ph = document.createElement('div')
        ph.className = 'hover-placeholder'
        ph.innerHTML = FILE_SVG
        img.replaceWith(ph)
        marker.getTooltip()?.update()
      },
      { once: true }
    )
    img.src = thumbUrl(this.generation, id)
    const name = document.createElement('div')
    name.className = 'hover-name'
    name.textContent = this.photos[id]?.name ?? ''
    box.append(img, name)
    return box
  }

  /**
   * Selection by a rectangle (tz.md, п. 4.4.3): Ctrl+drag on the map (not on a marker) draws it;
   * on release the photos whose markers are inside are reported, also those hidden in a group.
   * Shift+drag stays Leaflet's zoom to a box.
   */
  private boxSelect(): void {
    const container = this.map.getContainer()
    let start: L.Point | null = null
    let box: HTMLElement | null = null
    const corners = (a: L.Point, b: L.Point): [L.Point, L.Point] => [
      L.point(Math.min(a.x, b.x), Math.min(a.y, b.y)),
      L.point(Math.max(a.x, b.x), Math.max(a.y, b.y))
    ]
    const onMove = (e: MouseEvent): void => {
      if (!start || !box) return
      const [min, max] = corners(start, this.map.mouseEventToContainerPoint(e))
      Object.assign(box.style, { left: `${min.x}px`, top: `${min.y}px`, width: `${max.x - min.x}px`, height: `${max.y - min.y}px` })
    }
    const onUp = (e: MouseEvent): void => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      this.map.dragging.enable()
      box?.remove()
      box = null
      if (!start) return
      const [min, max] = corners(start, this.map.mouseEventToContainerPoint(e))
      start = null
      // A click, not a rectangle.
      if (max.x - min.x < 4 && max.y - min.y < 4) return
      const bounds = L.latLngBounds(this.map.containerPointToLatLng(min), this.map.containerPointToLatLng(max))
      const ids = [...this.markers].filter(([, m]) => bounds.contains(m.getLatLng())).map(([id]) => id)
      this.h.onBoxSelect(ids)
    }
    // Capture: the map must not start panning.
    container.addEventListener(
      'mousedown',
      (e) => {
        if (this.still || e.button !== 0 || !e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return
        if ((e.target as HTMLElement).closest('.leaflet-marker-icon, .leaflet-control')) return
        e.preventDefault()
        e.stopPropagation()
        this.map.dragging.disable()
        start = this.map.mouseEventToContainerPoint(e)
        box = document.createElement('div')
        box.className = 'select-box'
        container.append(box)
        document.addEventListener('mousemove', onMove)
        document.addEventListener('mouseup', onUp)
      },
      true
    )
  }

  /**
   * Alt+drag from a photo's marker (tz.md, п. 4.21): the photo becomes current, a sector from it
   * follows the mouse; on release the selected photos get its direction. The angle is taken on the screen: the map keeps angles
   * (Mercator), so it is the bearing from true north.
   */
  private aimDirection(): void {
    const container = this.map.getContainer()
    let from: L.LatLng | null = null
    const angle = (e: MouseEvent): number | null => {
      if (!from) return null
      const a = this.map.latLngToContainerPoint(from)
      const b = this.map.mouseEventToContainerPoint(e)
      // Too close to the photo to point anywhere.
      if (a.distanceTo(b) < 6) return null
      return Math.round(((Math.atan2(b.x - a.x, a.y - b.y) * 180) / Math.PI + 360) % 360)
    }
    const onMove = (e: MouseEvent): void => {
      const d = angle(e)
      if (d === null || d === this.aim) return
      this.aim = d
      this.showDirection()
    }
    const onUp = (): void => {
      document.removeEventListener('mousemove', onMove)
      document.removeEventListener('mouseup', onUp)
      this.map.dragging.enable()
      const d = this.aim
      from = null
      this.aim = null
      this.showDirection()
      if (d !== null) this.h.onDirection(d)
    }
    // Capture: the map must not start panning, nor a marker be dragged or clicked.
    container.addEventListener(
      'mousedown',
      (e) => {
        if (this.still || e.button !== 0 || !e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return
        if ((e.target as HTMLElement).closest('.leaflet-control')) return
        // Alt+drag does nothing else anywhere on the map: no panning, no marker moved.
        e.preventDefault()
        e.stopPropagation()
        this.aimed = true
        // Only from a photo's own marker, and only in marker mode (п. 4.21): not the empty map,
        // not a group, not a thumbnail.
        if (this.thumbs) return
        const target = e.target as Node
        let id: number | null = null
        for (const [pid, m] of this.markers) {
          if (m.getElement()?.contains(target)) {
            id = pid
            break
          }
        }
        const marker = id === null ? undefined : this.markers.get(id)
        if (id === null || !marker) return
        this.h.onAimPhoto(id)
        this.map.dragging.disable()
        from = marker.getLatLng()
        document.addEventListener('mousemove', onMove)
        document.addEventListener('mouseup', onUp)
      },
      true
    )
    container.addEventListener(
      'click',
      (e) => {
        if (e.altKey && !e.ctrlKey && !e.shiftKey) e.stopPropagation()
      },
      true
    )
  }

  /** Alt went up: true if it was used for Alt+drag, so its release must not open the menu bar (п. 4.21). */
  takeAltRelease(): boolean {
    const was = this.aimed
    this.aimed = false
    return was
  }

  /** Photos from the strip can be dropped anywhere on the map (п. 4.5). */
  private acceptDrops(): void {
    // The point under the mouse goes to the window too: over a track line the photos go onto the
    // track by their times (tz.md, п. 3.9.7), and the line stands out meanwhile.
    this.el.addEventListener('dragover', (e) => {
      if (this.still || !this.h.dragged()) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
      this.h.onDragOverMap(this.map.mouseEventToContainerPoint(e))
    })
    this.el.addEventListener('dragleave', (e) => {
      if (!this.el.contains(e.relatedTarget as Node | null)) this.h.onDragOverMap(null)
    })
    this.el.addEventListener('drop', (e) => {
      const ids = this.h.dragged()
      if (!ids || this.still) return
      e.preventDefault()
      e.stopPropagation()
      this.h.onDragOverMap(null)
      const at = this.dropPoint(e, ids)
      this.h.onDropPhotos(ids, at, this.map.mouseEventToContainerPoint(e))
      this.placedOnMark(at)
    })
  }

  /**
   * The point under the mouse; next to the found place mark — the mark itself (п. 5.3); next to the
   * mark of the current photo's place on a track — that place, when it is the photo dropped
   * (п. 3.9.7). `ids` — the photos dropped; null — a double click for the current photo.
   */
  private dropPoint(e: MouseEvent, ids: number[] | null = null): LatLon {
    const pt = this.map.mouseEventToContainerPoint(e)
    const near = (at: LatLon | null): boolean => !!at && this.map.latLngToContainerPoint([at.lat, at.lon]).distanceTo(pt) <= SNAP_PX
    const hint = this.h.snapPoint(ids)
    if (near(hint)) return hint!
    const mark = this.snapToPlaces(pt)
    if (mark) return mark
    const ll = this.map.containerPointToLatLng(pt).wrap()
    return { lat: ll.lat, lon: ll.lng }
  }

  /** The mark or a favourite place next to this point of the map (п. 5.3); null — none near. */
  private snapToPlaces(pt: L.Point): LatLon | null {
    const marks = [...(this.markPlace ? [this.markPlace] : []), ...(this.map.hasLayer(this.favoriteLayer) ? this.favorites : [])]
    for (const m of marks) if (this.map.latLngToContainerPoint([m.lat, m.lon]).distanceTo(pt) <= SNAP_PX) return { lat: m.lat, lon: m.lon }
    return null
  }

  /**
   * Shows the selected photos (п. 4.4.2): their markers get the selected look; if the marker of
   * the current photo or its group is off screen, the map pans to it without changing the zoom.
   */
  /** The current photo comes into view if its marker (or group) is off the map; the zoom stays. */
  revealCurrent(): void {
    const marker = this.current === null ? undefined : this.markers.get(this.current)
    if (!marker) return
    const target = this.shownAt(marker)
    if (!this.map.getBounds().pad(-0.08).contains(target)) this.map.panTo(target, { animate: false })
  }

  /** `pan` false: the map stays where it is (the photo was picked up to be dragged, п. 4.5). */
  setSelection(ids: ReadonlySet<number>, current: number | null, pan = true): void {
    const before = this.selected
    const moved = current !== this.current
    const previous = this.current
    this.selected = new Set(ids)
    this.current = current
    for (const id of before) {
      if (!ids.has(id)) this.markers.get(id)?.setIcon(this.iconFor(id, false))
    }
    for (const id of ids) {
      if (!before.has(id)) this.markers.get(id)?.setIcon(this.iconFor(id, true))
    }
    for (const id of new Set([...before, ...ids, previous, current])) {
      if (id !== null) this.markers.get(id)?.setZIndexOffset(this.zFor(id))
    }
    // The current pin is larger: the old current one shrinks back, the new one grows.
    for (const id of new Set([previous, current])) {
      if (id !== null) this.markers.get(id)?.setIcon(this.iconFor(id, ids.has(id)))
    }
    // A photo with coordinates or a track became current: the map goes there, the found place's
    // mark is not needed any more (п. 5.3). Not when a photo is picked up to be dragged (`pan` false).
    const cur = current === null ? undefined : this.photos[current]
    if (moved && pan && this.markFound && (cur?.coords || cur?.track)) this.clearPlace()
    const marker = current === null ? undefined : this.markers.get(current)
    if (marker && moved && pan) {
      const target = this.shownAt(marker)
      if (!this.map.getBounds().pad(-0.08).contains(target)) this.map.panTo(target)
    }
    this.highlightGroups()
  }

  /**
   * Shows a photo on the map (double click in the strip): the map zooms in only as far as needed
   * for the marker to come out of its group (or fans the group out when photos stand at one
   * point), then centres on the marker. Nothing for a photo without a marker.
   */
  showOnMap(photoId: number): void {
    const marker = this.markers.get(photoId)
    if (!marker) return
    this.cluster.zoomToShowLayer(marker, () => {
      this.map.panTo(marker.getLatLng())
      this.highlightGroups()
    })
  }

  /** Pans to a point if it is off screen; the zoom stays (pasted coordinates, п. 4.10). */
  reveal(at: LatLon): void {
    const ll = L.latLng(at.lat, at.lon)
    if (!this.map.getBounds().pad(-0.08).contains(ll)) this.map.panTo(ll)
  }

  /** Where the marker is shown at the current zoom: itself, or the group it is hidden in. */
  private shownAt(marker: L.Marker): L.LatLng {
    return this.groupOf(marker)?.getLatLng() ?? marker.getLatLng()
  }

  /** The group hiding the marker at the current zoom; null if the marker is shown by itself. */
  private groupOf(marker: L.Marker): ClusterNode | null {
    const zoom = this.map.getZoom()
    let node = (marker as unknown as ClusterNode).__parent
    while (node && node._zoom > zoom) node = node.__parent
    // The top-level node (zoom below the lowest cluster level) is not shown on the map.
    if (!node || node._zoom < zoom || !node.__parent) return null
    return node
  }

  /**
   * The direction of the current photo (tz.md, п. 4.20): a translucent sector from its marker, only
   * from the street zoom (map.directionZoom, 15: farther out it would cover kilometres and say nothing),
   * while the marker is on the map by itself (not hidden in a group) and the photo has a direction.
   * Follows the selection, zoom and moves (called with the group highlight).
   */
  private showDirection(): void {
    const id = this.current
    const marker = id === null ? undefined : this.markers.get(id)
    const coords = id === null ? null : (this.photos[id]?.coords ?? null)
    // Alt+drag (п. 4.21): the sector being aimed, at any zoom, even with the marker in a group.
    const aiming = this.aim !== null && coords !== null
    const deg = aiming ? this.aim! : id === null ? undefined : this.photos[id]?.direction
    const near = this.map.getZoom() >= this.directionZoom
    // Not with thumbnails: the thumbnail over the point would hide it (п. 4.20).
    const show = this.thumbs ? false : aiming || (!this.still && near && marker && deg !== undefined && this.map.hasLayer(marker) && !this.groupOf(marker))
    if (!show || deg === undefined) {
      this.direction?.remove()
      this.direction = null
      return
    }
    const at = marker?.getLatLng() ?? L.latLng(coords!.lat, coords!.lon)
    const key = `${id}:${deg}`
    if (this.direction && this.direction.options.alt === key) {
      this.direction.setLatLng(at)
      return
    }
    this.direction?.remove()
    this.direction = L.marker(at, {
      icon: L.divIcon({ className: 'photo-direction', html: directionSvg(deg), iconSize: [120, 120], iconAnchor: [60, 60] }),
      interactive: false,
      keyboard: false,
      alt: key,
      zIndexOffset: -1000
    }).addTo(this.map)
  }

  /** Groups that hide selected photos get the selected look. */
  private highlightGroups(): void {
    this.showDirection()
    for (const el of this.highlighted) el.classList.remove('selected')
    this.highlighted = []
    for (const id of this.selected) {
      const marker = this.markers.get(id)
      if (!marker) continue
      const visible = this.cluster.getVisibleParent(marker) as unknown as ClusterNode | null
      if (visible && visible !== (marker as unknown as ClusterNode) && visible._icon) {
        visible._icon.classList.add('selected')
        this.highlighted.push(visible._icon)
      }
    }
  }

  /** Moves the map to a found place and puts the mark there (п. 5.3). */
  showPlace(place: Place): void {
    this.setMark(place)
    this.markFound = { ...place }
    this.goTo(place)
  }

  /** Moves the map to a place (a favourite: no mark, it has its own star). */
  goTo(place: Place): void {
    const ll = L.latLng(place.lat, place.lon)
    if (place.bounds) {
      const [s, w, n, e] = place.bounds
      this.map.fitBounds(L.latLngBounds([s, w], [n, e]), { maxZoom: 17 })
    } else {
      this.map.setView(ll, Math.max(this.map.getZoom(), 15))
    }
  }

  /**
   * The mark (п. 5.3): one on the map — a new one takes the old one's place. It is dragged by
   * itself (photos stay), keeps its name; a right click gives its menu.
   */
  private setMark(place: Place): void {
    this.markPlace = { ...place }
    const ll = L.latLng(place.lat, place.lon)
    if (!this.place) {
      const mark = L.marker(ll, { icon: placeIcon(this.style.color), keyboard: false, zIndexOffset: MARK_Z, draggable: true })
      // A double click on the mark itself gives the current photo exactly its point (п. 4.4.2).
      mark.on('dblclick', () => {
        if (!this.markPlace) return
        const at = { lat: this.markPlace.lat, lon: this.markPlace.lon }
        if (this.h.onMapDoubleClick(at)) this.placedOnMark(at)
      })
      mark.on('dragstart', () => mark.closeTooltip())
      mark.on('dragend', () => {
        const to = mark.getLatLng().wrap()
        if (!this.markPlace) return
        // Moved: the found place's outline no longer fits it; the name stays.
        const { name } = this.markPlace
        this.markPlace = { name, lat: to.lat, lon: to.lng }
        mark.unbindTooltip().bindTooltip(markLabel(this.markPlace), { direction: 'top', offset: [0, -14] })
      })
      mark.on('contextmenu', (e: L.LeafletMouseEvent) => {
        e.originalEvent.preventDefault()
        if (this.still || !this.markPlace) return
        this.h.onPlaceMenu('mark', e.originalEvent.clientX, e.originalEvent.clientY, { lat: this.markPlace.lat, lon: this.markPlace.lon }, -1)
      })
      this.place = mark.addTo(this.map)
    } else {
      this.place.setLatLng(ll)
    }
    this.place.unbindTooltip().bindTooltip(markLabel(this.markPlace), { direction: 'top', offset: [0, -14] })
  }

  /** The place of the mark, as it stands now; null — no mark. */
  mark(): Place | null {
    return this.markPlace ? { ...this.markPlace } : null
  }

  clearPlace(): void {
    this.place?.remove()
    this.place = null
    this.markPlace = null
    this.markFound = null
  }

  /**
   * The mark of a found place goes once a photo is put exactly on it (п. 5.3): the photo stands there
   * now, the place is in the search history. A mark from a right click stays.
   */
  private placedOnMark(at: LatLon | null): void {
    const m = this.markPlace
    if (at && m && this.markFound && m.lat === at.lat && m.lon === at.lon) this.clearPlace()
  }

  /** The found place the mark stands for — the current place of the search (п. 5.3); null — none. */
  currentPlace(): Place | null {
    return this.markFound ? { ...this.markFound } : null
  }

  /** The keys go to the map (its «+» / «−»), e.g. after a place is chosen in the search (п. 5.3). */
  focus(): void {
    this.map.getContainer().focus({ preventScroll: true })
  }

  /** Ctrl + arrows (tz.md, п. 4.4.1): the map moves by a quarter of its size. */
  panStep(dx: -1 | 0 | 1, dy: -1 | 0 | 1): void {
    const size = this.map.getSize()
    this.map.panBy([dx * size.x * 0.25, dy * size.y * 0.25])
  }

  /** The favourite places (п. 5.3), in the order of the list: drawn anew. */
  setFavorites(list: readonly Place[]): void {
    this.favorites = [...list]
    this.map.closePopup()
    this.favoriteLayer.clearLayers()
    list.forEach((p, i) => {
      const m = L.marker([p.lat, p.lon], { icon: FAVORITE_ICON, keyboard: false, zIndexOffset: FAVORITE_Z, draggable: true })
      m.bindTooltip(markLabel(p), { direction: 'top', offset: [0, -11] })
      m.on('dragstart', () => m.closeTooltip())
      m.on('dragend', () => {
        const to = m.getLatLng().wrap()
        this.h.onFavoriteMoved(i, { lat: to.lat, lon: to.lng })
      })
      m.on('dblclick', () => this.h.onMapDoubleClick({ lat: p.lat, lon: p.lon }))
      m.on('contextmenu', (e: L.LeafletMouseEvent) => {
        e.originalEvent.preventDefault()
        if (this.still) return
        this.h.onPlaceMenu('favorite', e.originalEvent.clientX, e.originalEvent.clientY, { lat: p.lat, lon: p.lon }, i)
      })
      m.addTo(this.favoriteLayer)
    })
  }

  /**
   * The name of a favourite place edited right above its star (п. 5.3): the text is selected, so
   * typing replaces it; Enter keeps it, Esc or a click elsewhere leaves the name as it was.
   */
  editFavoriteName(index: number, done: (name: string) => void): void {
    const p = this.favorites[index]
    if (!p) return
    const ll = L.latLng(p.lat, p.lon)
    if (!this.map.getBounds().contains(ll)) this.map.panTo(ll, { animate: false })
    const input = document.createElement('input')
    input.type = 'text'
    input.className = 'favorite-name'
    input.value = p.name
    input.spellcheck = false
    let finished = false
    const popup = L.popup({ closeButton: false, autoPan: true, className: 'favorite-popup', offset: [0, -8], minWidth: 280 })
    const finish = (keep: boolean): void => {
      if (finished) return
      finished = true
      const name = input.value.trim()
      this.map.closePopup(popup)
      if (keep && name && name !== p.name) done(name)
    }
    input.addEventListener('keydown', (e) => {
      e.stopPropagation()
      if (e.key === 'Enter') finish(true)
      else if (e.key === 'Escape') finish(false)
    })
    // The hover name of the star would stand behind the field.
    this.favoriteLayer.eachLayer((l) => (l as L.Marker).closeTooltip())
    popup.setLatLng(ll).setContent(input)
    popup.on('remove', () => finish(false))
    popup.openOn(this.map)
    L.DomEvent.disableClickPropagation(input)
    input.focus()
    input.select()
  }

  /** Leaflet must recompute its size after the layout changes. */
  invalidateSize(): void {
    this.map.invalidateSize()
  }
}

/** Muted blue of the direction beam: quiet on the map, apart from the marker colours. */
const BEAM = '#2f6db5'

/**
 * A beam (tz.md, п. 4.20): a sector of 50° and 52 px pointing to `deg` (clockwise from north)
 * from the centre of a 120 px box; denser at the marker, lighter at the edge, a thin outline so
 * that it reads on a busy map.
 */
function directionSvg(deg: number): string {
  const r = 52
  const half = 25
  const color = BEAM
  const p = (a: number): string => {
    const rad = ((a - 90) * Math.PI) / 180
    return `${(60 + r * Math.cos(rad)).toFixed(1)},${(60 + r * Math.sin(rad)).toFixed(1)}`
  }
  return (
    `<svg width="120" height="120" viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">` +
    `<defs><radialGradient id="dir-fade" cx="60" cy="60" r="${r}" gradientUnits="userSpaceOnUse">` +
    `<stop offset="0" stop-color="${color}" stop-opacity="0.5"/><stop offset="1" stop-color="${color}" stop-opacity="0.12"/></radialGradient></defs>` +
    `<path d="M60,60 L${p(deg - half)} A${r},${r} 0 0 1 ${p(deg + half)} Z" fill="url(#dir-fade)" stroke="${color}" stroke-opacity="0.55" stroke-width="1"/></svg>`
  )
}
