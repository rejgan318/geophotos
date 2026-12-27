import L from './leaflet-global'
import { land, slide } from './badge-anim'
import 'leaflet.markercluster'
import 'leaflet/dist/leaflet.css'
import 'leaflet.markercluster/dist/MarkerCluster.css'
import { thumbUrl, type InitData } from '@shared/ipc'
import { DEFAULT_AIM_METERS, DEFAULT_FOV, bearing, destination } from '@shared/aim'
import { type LatLon, type Photo } from '@shared/photo'
import { distance } from '@shared/track'
import type { Place } from '@shared/search'
import type { MarkerStyle } from '@shared/settings'
import { GroupRing } from './group-ring'
import { FAVORITE_SVG, FILE_SVG, pinSvg } from './icons'

/** The selected pin differs only by color, not by size (tz.md, § 4.8.1). */
function pinIcon(style: MarkerStyle, selected: boolean, scale = 1): L.DivIcon {
  const h = Math.round(style.size * scale)
  const w = Math.round((h * 24) / 34)
  return L.divIcon({
    className: selected ? 'photo-pin selected' : 'photo-pin',
    html: pinSvg(selected ? style.selectedColor : style.color),
    iconSize: [w, h],
    iconAnchor: [w / 2, h],
    // The thumbnail on hover sits right above the pin (tz.md, § 4.8.2).
    tooltipAnchor: [0, -h]
  })
}

/**
 * A photo's thumbnail standing on its point (tz.md, § 4.8.3): a frame with the picture and a tail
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

/** Mark of a found place (tz.md, § 5.3): a ring, unlike the photo pins. */
function placeIcon(color: string): L.DivIcon {
  return L.divIcon({ className: 'place-mark', html: `<div style="--mark:${color}"></div>`, iconSize: [26, 26], iconAnchor: [13, 13] })
}

/** A favourite place (tz.md, § 5.3): a yellow disc with a white star, unlike the photo pins. */
const FAVORITE_ICON = L.divIcon({
  className: 'favorite-mark',
  html: FAVORITE_SVG,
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
 * The mark and the favourite places stand above the photo markers and thumbnails (tz.md, § 5.3):
 * Leaflet orders markers by their screen height plus the offset; the current photo has 20000.
 */
const MARK_Z = 60000
const FAVORITE_Z = 50000

/** Two clicks within this time (ms) are a double click. */
const DOUBLE_CLICK_MS = 500

/** Internal parts of Leaflet.markercluster used to find the group a marker is hidden in. */
interface ClusterNode {
  _zoom: number
  __parent?: ClusterNode
  _icon?: HTMLElement | null
  getLatLng(): L.LatLng
}

/** Internal parts of a group of Leaflet.markercluster used to drag it (tz.md, § 4.7). */
interface GroupNode extends L.MarkerCluster {
  _zoom: number
  _latlng: L.LatLng
  _childClusters: GroupNode[]
  /** Puts the icon where the group is. */
  update(): this
}

/** The same for the whole layer of groups. */
interface GroupLayer {
  _maxZoom: number
  _featureGroup: L.FeatureGroup
  /** The group whose fan is open. */
  _spiderfied: GroupNode | null
  _noanimationUnspiderfy(): void
}

export interface MapHandlers {
  onMarkerClick(photoId: number, mods: { ctrl: boolean; shift: boolean }): void
  /** A right click on the marker of a photo (not of a group): its context menu (tz.md, § 4.19). */
  onMarkerContextMenu(photoId: number, x: number, y: number): void
  /** A right click on a group: the photos in it, the earliest first (tz.md, § 4.19). */
  onGroupContextMenu(photoIds: number[], x: number, y: number): void
  /** A marker was dragged to a new point: all photos at its old point move there (§ 4.7). */
  onMarkerMoved(photoId: number, to: LatLon): Promise<void>
  /** A group that fans out on a click was dragged from one point to another (§ 4.7): its photos. */
  onGroupMoved(ids: number[], from: LatLon, to: LatLon): Promise<void>
  /** Photos dragged from the strip were dropped onto the map (§ 4.5); `px` — the drop point on the map. */
  /** `shift` — dropped with Shift: onto a track line it sets the camera's clock (tz.md, § 3.9.8). */
  onDropPhotos(ids: number[], at: LatLon, px: L.Point, shift: boolean): void
  /** The photos being dragged from the strip right now, or null. */
  dragged(): number[] | null
  /** The map moved or zoomed, or another tile source was chosen (kept for the next run). */
  onViewChanged(): void
  /** Ctrl+drag on the map drew a rectangle: the photos with markers inside it (§ 4.4.3). */
  onBoxSelect(ids: number[]): void
  /**
   * The point a drop snaps to (the place of the current photo on a track, § 3.9.7) for these
   * dropped photos; null — none.
   */
  snapPoint(ids: number[]): LatLon | null
  /** Photos dragged over the map: the point under the mouse (container px); null — they left it. */
  onDragOverMap(px: L.Point | null): void
  /**
   * A right click on the mark or on a favourite place (`index` in the favourites), or on the empty
   * map, which puts the mark there first (tz.md, § 5.3): its menu at this point of the window.
   */
  onPlaceMenu(kind: 'mark' | 'favorite', x: number, y: number, at: LatLon, index: number): void
  /** A favourite place was dragged to a new point (§ 5.3). */
  onFavoriteMoved(index: number, to: LatLon): void
  /**
   * Alt+drag from the current photo ended (tz.md, § 4.21), or the handle at the end of its sector
   * was dragged (then `ids` is only the current photo; null — the selected photos): the point of what
   * was shot.
   */
  onTarget(ids: number[] | null, target: LatLon): void
  /** Alt+press on a photo's marker (§ 4.21): it becomes the current photo; the selection stays if it is in it. */
  onAimPhoto(id: number): void
  /** The map is about to go to a found or favourite place (tz.md, § 4.23): where it was is kept for Alt+←. */
  onJump(): void
}

/**
 * The map: tile sources with a switcher, photo markers grouped into clusters (tz.md, §§ 5.1, 4.8),
 * the selected photos shown on it (§ 4.4.2), editing by dragging (§§ 4.5, 4.7) and the mark of
 * a found place (§ 5.3).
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
  private readonly thumbSize: number
  /** Thumbnails of the group under the mouse (tz.md, § 4.8.2.1). */
  private readonly ring: GroupRing
  /** Thumbnails instead of markers (T, View menu; tz.md, § 4.8.3). */
  private thumbs = false
  /** The photo of each marker: a group shows its earliest photo. */
  private readonly photoOf = new WeakMap<L.Marker, number>()
  private markers = new Map<number, L.Marker>()
  private selected: ReadonlySet<number> = new Set()
  private current: number | null = null
  private highlighted: HTMLElement[] = []
  private place: L.Marker | null = null
  /** The place the mark stands for (§ 5.3): found, or a point with no name (a right click). */
  private markPlace: Place | null = null
  /** The found place the mark was put for (kept when the mark is dragged); null — a right click put it, or none. */
  private markFound: Place | null = null
  /** Favourite places (§ 5.3), always on the map above the photo markers. */
  private readonly favoriteLayer = L.layerGroup()
  private favorites: Place[] = []
  /** Photos that pass the strip filter (tz.md, § 4.13); null — all. Others have no marker. */
  private shown: ReadonlySet<number> | null = null
  /** The track view (tz.md, § 3.9.6): the map is dimmed and still, without photo markers. */
  private still = false
  /** When a group was last clicked (ms): the second click of a double click is not taken (§ 4.4.2). */
  private groupClickAt = 0
  /** The last click on a photo marker: its photo and when (ms), for a double click (§ 4.4.2). */
  private markerClick = { id: -1, at: 0 }
  /** Where the camera of the current photo looked (tz.md, § 4.20): a sector from its point. */
  private beam: L.Polygon | null = null
  /** The beam's own drawing layer, with its gradient. */
  private readonly beamRenderer: L.SVG
  private beamGradient: SVGRadialGradientElement | null = null
  private beamApex: L.LatLng | null = null
  /** Length of the beam, layer px. */
  private beamLength = 1
  /** The handle at the end of the beam (§ 4.21): drags the point of what was shot. */
  private handle: L.Marker | null = null
  private handleDragged = false
  /** Alt+drag or the handle dragged (tz.md, § 4.21): the point aimed at so far; null — none. */
  private aim: LatLon | null = null
  /** An Alt+drag happened while Alt was down: its release must not open the menu bar. */
  private aimed = false

  constructor(
    private readonly el: HTMLElement,
    config: InitData['map'],
    private readonly h: MapHandlers
  ) {
    this.style = config.markers
    this.hoverSize = config.hoverThumbSize
    this.thumbSize = config.thumbSize
    this.thumbs = config.thumbnails
    this.icon = pinIcon(this.style, false)
    this.selectedIcon = pinIcon(this.style, true)
    this.currentIcon = pinIcon(this.style, true, 1.25)

    // Arrow keys belong to the strip (§ 4.4.1); +/- still zoom. A double click only zooms, also on
    // the mark, a favourite place and a photo marker; it never changes coordinates (§ 4.4.2).
    this.map = L.map(el, { zoomControl: true, worldCopyJump: true, keyboardPanDelta: 0, doubleClickZoom: false })
    this.map.on('dblclick', (e: L.LeafletMouseEvent) => {
      // The second click of a double click on a group: the first one has already zoomed to it.
      if (Date.now() - this.groupClickAt < DOUBLE_CLICK_MS) return
      this.zoomAround(e.latlng, e.originalEvent.shiftKey)
    })

    const layers: Record<string, L.TileLayer> = {}
    const keys = new Map<L.Layer, string>()
    let first: L.TileLayer | undefined
    let chosen: L.TileLayer | undefined
    // Every source can be chosen at any zoom: beyond its own maximum its tiles are enlarged
    // (tz.md, § 5.1), so the map can zoom as far as the most detailed source.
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
    // A double click on a group is one click (§ 4.4.2): its second click is not taken, otherwise it
    // would zoom again or hit whatever came under the cursor. The library binds this on adding.
    const group = this.cluster as unknown as { _zoomOrSpiderfy(e: { type: string }): void }
    const zoomOrSpiderfy = group._zoomOrSpiderfy.bind(group)
    group._zoomOrSpiderfy = (e) => {
      if (e.type === 'clusterclick') {
        const now = Date.now()
        if (now - this.groupClickAt < DOUBLE_CLICK_MS) return
        this.groupClickAt = now
      }
      zoomOrSpiderfy(e)
    }
    this.map.addLayer(this.cluster)

    // Groups are re-created when the map moves or zooms: mark the selected ones again. The group
    // layer is added when the map gets its first view, so this waits for it too: otherwise it would
    // run before the groups are redrawn, and a far move would lose the mark.
    this.map.whenReady(() => this.map.on('zoomend moveend', () => this.highlightGroups()))
    this.cluster.on('animationend spiderfied unspiderfied', () => this.highlightGroups())
    this.cluster.on('clustercontextmenu', (ev) => {
      const e = ev as L.LeafletMouseEvent
      e.originalEvent.preventDefault()
      const ids = (e.propagatedFrom as L.MarkerCluster).getAllChildMarkers().flatMap((m) => this.photoOf.get(m) ?? [])
      if (ids.length) this.h.onGroupContextMenu(ids.sort((a, b) => a - b), e.originalEvent.clientX, e.originalEvent.clientY)
    })
    // The library leaves a fanned-out group half-seen at its point; thumbnails would cover it only
    // in part, so in the thumbnail mode it is hidden until the fan closes (then it is shown again).
    this.cluster.on('spiderfied', (e) => {
      if (this.thumbs) e.cluster.setOpacity(0)
    })

    // Over the markers, under the controls of the map; the mouse goes through it to the group.
    const ringPane = this.map.createPane('ring')
    ringPane.style.zIndex = '660'
    ringPane.style.pointerEvents = 'none'
    this.ring = new GroupRing(ringPane, this.hoverSize, this.thumbSize)
    this.cluster.on('clustermouseover', (ev) => {
      const e = ev as L.LeafletMouseEvent
      this.showRing(e.propagatedFrom as L.MarkerCluster, e.originalEvent)
    })
    this.cluster.on('clustermouseout clusterclick', () => this.ring.hide())
    // A press starts a click, a drag or a menu; groups are re-created when the map zooms.
    el.addEventListener('mousedown', () => this.ring.hide(), true)
    this.map.on('movestart zoomstart', () => this.ring.hide())

    // The beam lies under the markers and over the tracks (§ 4.20).
    this.map.createPane('beam').style.zIndex = '460'
    this.beamRenderer = L.svg({ pane: 'beam', padding: 0.5 })
    this.beamRenderer.on('add', () => {
      const svg = (this.beamRenderer as unknown as { _container: SVGSVGElement })._container
      const ns = 'http://www.w3.org/2000/svg'
      const defs = document.createElementNS(ns, 'defs')
      const g = document.createElementNS(ns, 'radialGradient')
      g.id = BEAM_FADE
      g.setAttribute('gradientUnits', 'userSpaceOnUse')
      for (const [offset, opacity] of [['0', '0.5'], ['1', '0.12']] as const) {
        const stop = document.createElementNS(ns, 'stop')
        stop.setAttribute('offset', offset)
        stop.setAttribute('stop-color', BEAM)
        stop.setAttribute('stop-opacity', opacity)
        g.append(stop)
      }
      defs.append(g)
      svg.prepend(defs)
      this.beamGradient = g
      this.fadeBeam()
    })
    this.map.on('zoomend viewreset', () => this.fadeBeam())

    this.acceptDrops()
    this.boxSelect()
    this.aimDirection()
    this.favoriteLayer.addTo(this.map)
    // A right click on the empty map puts the mark there with its menu (tz.md, § 5.3). Markers
    // do not pass their clicks on to the map; a track line does — the mark goes there too.
    this.map.on('contextmenu', (e: L.LeafletMouseEvent) => {
      e.originalEvent.preventDefault()
      if (this.still) return
      const ll = e.latlng.wrap()
      this.setMark({ name: '', lat: ll.lat, lon: ll.lng })
      this.markFound = null
      this.h.onPlaceMenu('mark', e.originalEvent.clientX, e.originalEvent.clientY, { lat: ll.lat, lon: ll.lng }, -1)
    })
    // Where the map was at the end of the last run; the first time, the settings' view (§ 7.1).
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

  /**
   * The thumbnails of a group (tz.md, § 4.8.2.1), the earliest photo first; not while something is
   * dragged and not around the middle of an open fan.
   */
  private showRing(group: L.MarkerCluster, e: MouseEvent): void {
    if (this.still || e.buttons !== 0) return
    if ((this.cluster as unknown as GroupLayer)._spiderfied === (group as unknown as GroupNode)) return
    // Ids follow the strip, which is in time order.
    const ids = group.getAllChildMarkers().flatMap((m) => this.photoOf.get(m) ?? [])
    const photos = ids.sort((a, b) => a - b).map((id) => ({ url: thumbUrl(this.generation, id), name: this.photos[id]?.name ?? '', selected: this.thumbs && this.selected.has(id) }))
    const icon = (group as unknown as ClusterNode)._icon
    if (!icon) return
    const { x, y } = this.map.latLngToLayerPoint(group.getLatLng())
    // In the thumbnail mode the photos turn where the group's thumbnail stands, always above the point.
    if (this.thumbs) return this.ring.show({ x, y, radius: 0, icon }, photos, false)
    const radius = icon.offsetHeight / 2
    const above = this.map.latLngToContainerPoint(group.getLatLng()).y - radius
    const below = this.map.getSize().y - above - 2 * radius
    this.ring.show({ x, y, radius, icon }, photos, above < this.ring.reach && below > above)
  }

  /** Markers or thumbnails on the map (tz.md, § 4.8.3); the view stays. */
  setThumbnails(on: boolean): void {
    if (on === this.thumbs) return
    this.thumbs = on
    this.ring.hide()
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
    // The current photo a quarter larger, as its pin (tz.md, § 4.8.3).
    const size = id === this.current ? Math.round(this.thumbSize * 1.25) : this.thumbSize
    return thumbIcon(thumbUrl(this.generation, id), size, selected)
  }

  /** Selected photos are drawn over the others, the current one over all (§ 4.4.2). */
  private zFor(id: number): number {
    return id === this.current ? 20000 : this.selected.has(id) ? 10000 : 0
  }

  /** The Leaflet map, for controls placed on it (search box). */
  get leaflet(): L.Map {
    return this.map
  }

  /** Place, zoom and tile source of the map now (kept for the next run, § 7.1). */
  view(): { lat: number; lon: number; zoom: number; source: string } {
    const c = this.map.getCenter().wrap()
    return { lat: c.lat, lon: c.lng, zoom: this.map.getZoom(), source: this.source }
  }

  /**
   * Markers of photos with coordinates. With `fit` the view shows them all (§ 5.2); without
   * photos with coordinates, or without `fit` (the folder of the last run), the map stays (§ 7.3).
   */
  setPhotos(photos: Photo[], generation: number, fit: boolean): void {
    this.ring.hide()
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
    this.highlightGroups()
    if (fit) this.fitMarkers()
  }

  /**
   * Fits the view to the markers shown now: on opening a folder (§ 5.2) and on a click on a
   * filter button (§ 4.13); with `extra` — the tracks too (§ 3.9.5). False (and the view stays)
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
   * The track view (tz.md, § 3.9.6): the map is a still, slightly dimmed background — no panning,
   * zooming, photo markers or editing; `false` makes it the working map again.
   */
  setStill(on: boolean): void {
    if (on === this.still) return
    this.still = on
    this.ring.hide()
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
   * Fits the view to the markers of some photos (added files, tz.md, § 3.1) that are shown now.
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
    // Added tracks (tz.md, § 3.9.2).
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

  /** Where each photo's marker was put last (event animation: a moved one slides from there). */
  private readonly placedAt = new Map<number, L.LatLng>()
  /** Photos whose markers the user has just dragged (they do not slide). */
  private readonly draggedNow = new Set<number>()

  private refreshMarker(id: number): void {
    const old = this.markers.get(id)
    // Where the photo stood on the map: its marker slides from there — unless the user has just
    // dragged it there himself.
    const was = this.placedAt.get(id)
    const dragged = this.draggedNow.delete(id)
    if (old) this.cluster.removeLayer(old)
    this.markers.delete(id)
    const p = this.photos[id]
    const m = p ? this.makeMarker(p) : null
    if (!m) return
    this.markers.set(id, m)
    this.cluster.addLayer(m)
    // Event animation (tz.md, § 4.22): a photo that has got coordinates lands; one moved slides.
    // On the next frame: the selection redraws the icons right after this, and the element with them.
    const landed = !old
    const from = old && was && !dragged ? was : null
    requestAnimationFrame(() => {
      if (this.markers.get(id) !== m) return
      const icon = m.getElement()
      if (!icon) return
      if (landed) land(icon)
      else if (from) {
        const a = this.map.latLngToContainerPoint(from)
        const b = this.map.latLngToContainerPoint(m.getLatLng())
        const d = a.distanceTo(b)
        if (d > 2 && d < 1500) slide(icon, a.x - b.x, a.y - b.y)
      }
    })
  }

  /**
   * The filter of the strip applies to the map too (tz.md, § 4.13): only the given photos keep
   * their markers. The view does not change.
   */
  setShown(shown: ReadonlySet<number>): void {
    this.ring.hide()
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
    this.placedAt.set(p.id, L.latLng(p.coords.lat, p.coords.lon))
    const m = L.marker(L.latLng(p.coords.lat, p.coords.lon), {
      icon: this.iconFor(p.id, this.selected.has(p.id)),
      zIndexOffset: this.zFor(p.id),
      draggable: true,
      autoPan: true
    })
    this.photoOf.set(m, p.id)
    // The photo's thumbnail over the pin while the mouse is on it, not while it is dragged
    // (§ 4.8.2); thumbnails on the map need none. Made on the first hover and kept: Leaflet
    // asks for the content again on every update.
    if (!this.thumbs) {
      let thumb: HTMLElement | null = null
      m.bindTooltip(() => (thumb ??= this.hoverThumb(p.id, m)), { direction: 'top', className: 'hover-thumb', opacity: 1 })
      m.on('dragstart', () => m.closeTooltip())
    }
    // A double click zooms to the marker (§ 4.4.2). Counted by clicks on the same photo, not by the
    // browser's dblclick: the first click selects the photo and its icon is replaced, so the second
    // click lands on another element and the browser sees no double click.
    m.on('click', (e: L.LeafletMouseEvent) => {
      const now = Date.now()
      const second = this.markerClick.id === p.id && now - this.markerClick.at < DOUBLE_CLICK_MS
      this.markerClick = second ? { id: -1, at: 0 } : { id: p.id, at: now }
      if (second) this.zoomAround(m.getLatLng(), e.originalEvent.shiftKey)
      else this.h.onMarkerClick(p.id, { ctrl: e.originalEvent.ctrlKey, shift: e.originalEvent.shiftKey })
    })
    m.on('contextmenu', (e: L.LeafletMouseEvent) => {
      e.originalEvent.preventDefault()
      this.h.onMarkerContextMenu(p.id, e.originalEvent.clientX, e.originalEvent.clientY)
    })
    m.on('dragend', () => {
      // The user put it there: no slide from where it was.
      this.draggedNow.add(p.id)
      // Let go next to the mark or a favourite place: exactly onto it (tz.md, § 4.7).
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
   * Thumbnail with the file name shown over a hovered marker (tz.md, § 4.8.2): the strip's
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
   * Selection by a rectangle (tz.md, § 4.4.3): Ctrl+drag on the map (not on a marker) draws it;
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
   * Alt+drag from a photo's marker (tz.md, § 4.21): the photo becomes current, a sector from it
   * follows the mouse; on release the point under it is what was shot, for the selected photos.
   */
  private aimDirection(): void {
    const container = this.map.getContainer()
    let from: L.LatLng | null = null
    const point = (e: MouseEvent): LatLon | null => {
      if (!from) return null
      const b = this.map.mouseEventToContainerPoint(e)
      // Too close to the photo to point anywhere.
      if (this.map.latLngToContainerPoint(from).distanceTo(b) < 6) return null
      const ll = this.map.containerPointToLatLng(b)
      return { lat: ll.lat, lon: ll.lng }
    }
    const onMove = (e: MouseEvent): void => {
      const d = point(e)
      if (d === null) return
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
      if (d !== null) {
        const ll = L.latLng(d.lat, d.lon).wrap()
        this.h.onTarget(null, { lat: ll.lat, lon: ll.lng })
      }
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
        // Only from a photo's own marker or thumbnail (§ 4.21): not the empty map, not a group.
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

  /** Ends «Set Direction…» if it is on (§ 4.21). */
  private stopAim: (() => void) | null = null

  /**
   * «Set Direction…» of the photo's menu (tz.md, § 4.21): the sector from the photo follows the
   * mouse with no button held; the point is set where the button goes up — a click, or a press,
   * drag and release, as with Alt+drag. Esc or a right click — nothing is set. `done` — it ended.
   */
  startAim(id: number, done: () => void): void {
    this.stopAim?.()
    const coords = this.photos[id]?.coords
    if (this.still || !coords) return done()
    const container = this.map.getContainer()
    const from = L.latLng(coords.lat, coords.lon)
    const point = (e: MouseEvent): LatLon | null => {
      const b = this.map.mouseEventToContainerPoint(e)
      if (this.map.latLngToContainerPoint(from).distanceTo(b) < 6) return null
      const ll = this.map.containerPointToLatLng(b)
      return { lat: ll.lat, lon: ll.lng }
    }
    const onControl = (e: Event): boolean => !!(e.target as HTMLElement).closest('.leaflet-control')
    const onMove = (e: MouseEvent): void => {
      const d = point(e)
      if (d === null) return
      this.aim = d
      this.showDirection()
    }
    // A press neither pans the map nor takes a marker; the click after the release goes nowhere.
    const onDown = (e: MouseEvent): void => {
      if (e.button !== 0 || onControl(e)) return
      e.preventDefault()
      e.stopPropagation()
    }
    const onClick = (e: MouseEvent): void => {
      if (onControl(e)) return
      e.preventDefault()
      e.stopPropagation()
    }
    const onUp = (e: MouseEvent): void => {
      if (e.button !== 0 || onControl(e)) return
      const d = point(e)
      if (d === null) return
      finish()
      const ll = L.latLng(d.lat, d.lon).wrap()
      this.h.onTarget(null, { lat: ll.lat, lon: ll.lng })
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      e.stopImmediatePropagation()
      finish()
    }
    const onMenu = (e: MouseEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      finish()
    }
    const finish = (): void => {
      document.removeEventListener('mousemove', onMove)
      container.removeEventListener('mousedown', onDown, true)
      container.removeEventListener('mouseup', onUp, true)
      container.removeEventListener('contextmenu', onMenu, true)
      window.removeEventListener('keydown', onKey, true)
      // The click of the release comes after it: taken away a moment later.
      window.setTimeout(() => container.removeEventListener('click', onClick, true))
      container.classList.remove('aiming')
      this.aim = null
      this.showDirection()
      this.stopAim = null
      done()
    }
    document.addEventListener('mousemove', onMove)
    container.addEventListener('mousedown', onDown, true)
    container.addEventListener('mouseup', onUp, true)
    container.addEventListener('click', onClick, true)
    container.addEventListener('contextmenu', onMenu, true)
    window.addEventListener('keydown', onKey, true)
    container.classList.add('aiming')
    this.stopAim = finish
  }

  /** Alt went up: true if it was used for Alt+drag, so its release must not open the menu bar (§ 4.21). */
  takeAltRelease(): boolean {
    const was = this.aimed
    this.aimed = false
    return was
  }

  /** Photos from the strip can be dropped anywhere on the map (§ 4.5). */
  private acceptDrops(): void {
    // The point under the mouse goes to the window too: over a track line the photos go onto the
    // track by their times (tz.md, § 3.9.7), and the line stands out meanwhile.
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
      this.h.onDropPhotos(ids, at, this.map.mouseEventToContainerPoint(e), e.shiftKey)
      this.placedOnMark(at)
    })
  }

  /**
   * The point under the mouse; next to the found place mark — the mark itself (§ 5.3); next to the
   * mark of the current photo's place on a track — that place, when it is the photo dropped
   * (§ 3.9.7). `ids` — the photos dropped.
   */
  private dropPoint(e: MouseEvent, ids: number[]): LatLon {
    const pt = this.map.mouseEventToContainerPoint(e)
    const near = (at: LatLon | null): boolean => !!at && this.map.latLngToContainerPoint([at.lat, at.lon]).distanceTo(pt) <= SNAP_PX
    const hint = this.h.snapPoint(ids)
    if (near(hint)) return hint!
    const mark = this.snapToPlaces(pt)
    if (mark) return mark
    const ll = this.map.containerPointToLatLng(pt).wrap()
    return { lat: ll.lat, lon: ll.lng }
  }

  /** The mark or a favourite place next to this point of the map (§ 5.3); null — none near. */
  private snapToPlaces(pt: L.Point): LatLon | null {
    const marks = [...(this.markPlace ? [this.markPlace] : []), ...(this.map.hasLayer(this.favoriteLayer) ? this.favorites : [])]
    for (const m of marks) if (this.map.latLngToContainerPoint([m.lat, m.lon]).distanceTo(pt) <= SNAP_PX) return { lat: m.lat, lon: m.lon }
    return null
  }

  /**
   * Shows the selected photos (§ 4.4.2): their markers get the selected look; if the marker of
   * the current photo or its group is off screen, the map pans to it without changing the zoom.
   */
  /** The current photo comes into view if its marker (or group) is off the map; the zoom stays. */
  revealCurrent(): void {
    const marker = this.current === null ? undefined : this.markers.get(this.current)
    if (!marker) return
    const target = this.shownAt(marker)
    if (!this.map.getBounds().pad(-0.08).contains(target)) this.map.panTo(target, { animate: false })
  }

  /** `pan` false: the map stays where it is (the photo was picked up to be dragged, § 4.5). */
  setSelection(ids: ReadonlySet<number>, current: number | null, pan = true): void {
    const before = this.selected
    const moved = current !== this.current
    // Another photo became current: «Set Direction…» was for the one before (§ 4.21).
    if (moved) this.stopAim?.()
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
    // mark is not needed any more (§ 5.3). Not when a photo is picked up to be dragged (`pan` false).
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

  /** Pans to a point if it is off screen; the zoom stays (pasted coordinates, § 4.10). */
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
   * The direction of the current photo (tz.md, § 4.20): a translucent sector from its point, as
   * wide as its field of view, reaching the point of what was shot (or 100 m without one); shown
   * while it is long enough on the map at this zoom to say something, the marker is on the map by
   * itself (not hidden in a group) and the photo has a direction. At its end a handle moves the
   * point of what was shot (§ 4.21). Follows the selection, zoom and moves (called with the group
   * highlight).
   */
  private showDirection(): void {
    const id = this.current
    const photo = id === null ? undefined : this.photos[id]
    const marker = id === null ? undefined : this.markers.get(id)
    const coords = photo?.coords ?? null
    // Alt+drag or the handle dragged (§ 4.21): the sector being aimed, at any zoom, even with the
    // marker in a group.
    const aiming = this.aim !== null && coords !== null
    let end: LatLon | null = null
    if (coords && aiming) end = this.aim
    else if (coords && photo?.direction !== undefined) end = photo.target ?? destination(coords, photo.direction, DEFAULT_AIM_METERS)
    // Not with thumbnails: the thumbnail over the point would hide it (§ 4.20).
    const visible = (): boolean => {
      if (this.still || !marker || !this.map.hasLayer(marker) || this.groupOf(marker)) return false
      const a = this.map.latLngToContainerPoint([coords!.lat, coords!.lon])
      return a.distanceTo(this.map.latLngToContainerPoint([end!.lat, end!.lon])) >= MIN_BEAM_PX
    }
    // With thumbnails too: the sector comes out from under the thumbnail's tail (§ 4.20, since 0.47.0).
    const show = coords !== null && end !== null && (aiming || visible())
    if (!show) {
      this.beam?.remove()
      this.beam = null
      if (!this.handleDragged) {
        this.handle?.remove()
        this.handle = null
      }
      return
    }
    const fov = photo?.fov ?? DEFAULT_FOV
    const points = sectorPoints(coords!, end!, fov)
    if (!points) return
    if (!this.beam) {
      this.beam = L.polygon(points, {
        pane: 'beam',
        renderer: this.beamRenderer,
        interactive: false,
        fillColor: `url(#${BEAM_FADE})`,
        fillOpacity: 1,
        color: BEAM,
        opacity: 0.55,
        weight: 1,
        lineJoin: 'round'
      }).addTo(this.map)
    } else this.beam.setLatLngs(points)
    this.beamApex = L.latLng(coords!.lat, coords!.lon)
    this.beamLength = Math.max(1, this.map.latLngToLayerPoint(this.beamApex).distanceTo(this.map.latLngToLayerPoint([end!.lat, end!.lon])))
    this.fadeBeam()
    // The handle: only on a direction there is, not while Alt+drag aims a new one.
    if (aiming && !this.handleDragged) {
      this.handle?.remove()
      this.handle = null
      return
    }
    if (this.handleDragged) return
    if (!this.handle) {
      this.handle = L.marker([end!.lat, end!.lon], {
        icon: L.divIcon({ className: 'beam-handle', iconSize: [12, 12], iconAnchor: [6, 6] }),
        draggable: true,
        keyboard: false,
        zIndexOffset: 2000
      }).addTo(this.map)
      this.handle.on('dragstart', () => {
        this.handleDragged = true
      })
      this.handle.on('drag', () => {
        const ll = this.handle!.getLatLng()
        this.aim = { lat: ll.lat, lon: ll.lng }
        this.showDirection()
      })
      this.handle.on('dragend', () => {
        const ll = this.handle!.getLatLng().wrap()
        const pid = this.current
        this.aim = null
        this.handleDragged = false
        this.showDirection()
        if (pid !== null) this.h.onTarget([pid], { lat: ll.lat, lon: ll.lng })
      })
    } else this.handle.setLatLng([end!.lat, end!.lon])
  }

  /**
   * The beam is denser at the photo and lighter to its end (§ 4.20): a radial gradient in the
   * renderer's own coordinates (layer points), so it is set again when the map zooms.
   */
  private fadeBeam(): void {
    const g = this.beamGradient
    if (!g || !this.beamApex) return
    const p = this.map.latLngToLayerPoint(this.beamApex)
    g.setAttribute('cx', String(p.x))
    g.setAttribute('cy', String(p.y))
    g.setAttribute('r', String(this.beamLength))
  }

  /** The groups that can already be dragged: their handlers are bound once. */
  private readonly draggableGroups = new WeakSet<GroupNode>()

  /**
   * A group is dragged as a marker (tz.md, § 4.7) if a click on it fans it out: its photos stand at
   * one point or a few metres apart. A group that only gathers photos of different places at this
   * zoom is not. Groups are re-created and change their photos: called with the highlight.
   */
  private armGroups(): void {
    const layer = this.cluster as unknown as GroupLayer
    layer._featureGroup.eachLayer((l) => {
      if (!(l instanceof L.MarkerCluster) || !l.dragging) return
      const group = l as unknown as GroupNode
      // The same check as the library's own on a click.
      let bottom = group
      while (bottom._childClusters.length === 1) bottom = bottom._childClusters[0]!
      if (bottom._zoom !== layer._maxZoom || bottom.getChildCount() !== group.getChildCount()) {
        group.dragging!.disable()
        return
      }
      if (!this.draggableGroups.has(group)) {
        this.draggableGroups.add(group)
        this.bindGroupDrag(group)
      }
      group.dragging!.enable()
    })
  }

  private bindGroupDrag(group: GroupNode): void {
    // The library gives groups no options of markers.
    Object.assign(group.options, { autoPan: true, autoPanPadding: [50, 50], autoPanSpeed: 10 })
    let from: L.LatLng | null = null
    group.on('dragstart', () => {
      from = group.getLatLng()
      // Dragged by the middle of its open fan: the fan closes first.
      ;(this.cluster as unknown as GroupLayer)._noanimationUnspiderfy()
    })
    // Taken off the map while dragged (the wheel zoomed it): it stays where it was.
    group.on('remove', () => {
      if (from) group._latlng = from
      from = null
    })
    group.on('dragend', () => {
      if (!from) return
      const start = from
      from = null
      const ids = group.getAllChildMarkers().flatMap((m) => this.photoOf.get(m) ?? [])
      const dropped = group.getLatLng()
      const snapped = this.snapToPlaces(this.map.latLngToContainerPoint(dropped))
      const ll = dropped.wrap()
      // The library counts by the photos, still at the old place; the icon stays where it was let go.
      group._latlng = start
      for (const id of ids) this.draggedNow.add(id)
      void this.h
        .onGroupMoved(ids, { lat: start.lat, lon: start.lng }, snapped ?? { lat: ll.lat, lon: ll.lng })
        .finally(() => {
          for (const id of ids) this.draggedNow.delete(id)
          // Nothing moved, or the same group took the photos again: it stands where they are.
          if ((this.cluster as unknown as GroupLayer)._featureGroup.hasLayer(group)) group.update()
          this.highlightGroups()
        })
      this.placedOnMark(snapped)
    })
  }

  /** Groups that hide selected photos get the selected look; those that can be dragged become so. */
  private highlightGroups(): void {
    this.showDirection()
    this.armGroups()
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

  /** Moves the map to a found place and puts the mark there (§ 5.3). */
  showPlace(place: Place): void {
    this.setMark(place)
    this.markFound = { ...place }
    this.goTo(place)
  }

  /** Moves the map to a place (a favourite: no mark, it has its own star). */
  goTo(place: Place): void {
    this.h.onJump()
    const ll = L.latLng(place.lat, place.lon)
    if (place.bounds) {
      const [s, w, n, e] = place.bounds
      this.map.fitBounds(L.latLngBounds([s, w], [n, e]), { maxZoom: 17 })
    } else {
      this.map.setView(ll, Math.max(this.map.getZoom(), 15))
    }
  }

  /**
   * The mark (§ 5.3): one on the map — a new one takes the old one's place. It is dragged by
   * itself (photos stay), keeps its name; a right click gives its menu.
   */
  private setMark(place: Place): void {
    this.markPlace = { ...place }
    const ll = L.latLng(place.lat, place.lon)
    if (!this.place) {
      const mark = L.marker(ll, { icon: placeIcon(this.style.color), keyboard: false, zIndexOffset: MARK_Z, draggable: true })
      mark.on('dblclick', (e: L.LeafletMouseEvent) => this.zoomAround(mark.getLatLng(), e.originalEvent.shiftKey))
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
   * The mark of a found place goes once a photo is put exactly on it (§ 5.3): the photo stands there
   * now, the place is in the search history. A mark from a right click stays.
   */
  private placedOnMark(at: LatLon | null): void {
    const m = this.markPlace
    if (at && m && this.markFound && m.lat === at.lat && m.lon === at.lon) this.clearPlace()
  }

  /** The found place the mark stands for — the current place of the search (§ 5.3); null — none. */
  currentPlace(): Place | null {
    return this.markFound ? { ...this.markFound } : null
  }

  /** The keys go to the map (its «+» / «−»), e.g. after a place is chosen in the search (§ 5.3). */
  focus(): void {
    this.map.getContainer().focus({ preventScroll: true })
  }

  /** A double click (§ 4.4.2): one step closer around this point, as Leaflet's own; Shift — farther. */
  private zoomAround(at: L.LatLng, out: boolean): void {
    if (this.still) return
    const z = this.map.getZoom()
    const delta = this.map.options.zoomDelta ?? 1
    this.map.setZoomAround(at, out ? z - delta : z + delta)
  }

  /** Ctrl + arrows (tz.md, § 4.4.1): the map moves by a quarter of its size. */
  panStep(dx: -1 | 0 | 1, dy: -1 | 0 | 1): void {
    const size = this.map.getSize()
    this.map.panBy([dx * size.x * 0.25, dy * size.y * 0.25])
  }

  /** The favourite places (§ 5.3), in the order of the list: drawn anew. */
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
      m.on('dblclick', (e: L.LeafletMouseEvent) => this.zoomAround(m.getLatLng(), e.originalEvent.shiftKey))
      m.on('contextmenu', (e: L.LeafletMouseEvent) => {
        e.originalEvent.preventDefault()
        if (this.still) return
        this.h.onPlaceMenu('favorite', e.originalEvent.clientX, e.originalEvent.clientY, { lat: p.lat, lon: p.lon }, i)
      })
      m.addTo(this.favoriteLayer)
    })
  }

  /**
   * The name of a favourite place edited right above its star (§ 5.3): the text is selected, so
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

/** Id of the gradient of the beam (one beam on the map). */
const BEAM_FADE = 'beam-fade'

/**
 * The sector is shown when it is at least this long on the screen (tz.md, § 4.20): shorter, at
 * this zoom it would say nothing. So a point of what was shot 800 m away shows at the zoom of a
 * town, 30 m away only near the houses.
 */
const MIN_BEAM_PX = 25

/** The sector from `from` to the distance of `to`, `fov` degrees wide, centred on the bearing to it. */
function sectorPoints(from: LatLon, to: LatLon, fov: number): L.LatLngExpression[] | null {
  const meters = distance(from, to)
  if (meters < 0.5) return null
  const mid = bearing(from, to)
  const steps = Math.max(2, Math.ceil(fov / 3))
  const arc: L.LatLngExpression[] = []
  for (let i = 0; i <= steps; i++) {
    const p = destination(from, mid - fov / 2 + (fov * i) / steps, meters)
    // The same side of the date line as the photo: the polygon must not wrap around the world.
    const lon = p.lon + Math.round((from.lon - p.lon) / 360) * 360
    arc.push([p.lat, lon])
  }
  return [[from.lat, from.lon], ...arc]
}
