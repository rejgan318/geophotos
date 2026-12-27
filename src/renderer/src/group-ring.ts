import { ringPlaces, ringTiming } from '@shared/ring'
import { lessMotion } from './badge-anim'
import { FILE_SVG } from './icons'

/** The thumbnails grow out of the group, ms: at once, as over a single marker. */
const APPEAR = 150
const FADE = 130
/** Half width of the loop against the size of the current thumbnail. */
const HALF_WIDTH = 0.6
/** The line of the name, px: as over a single marker (style.css). */
const NAME = 15

/** How the current thumbnail stands, px (style.css). */
interface Look {
  size: number
  frame: number
  /** From the group to the thumbnail: it turns freely, so it has no tail. */
  gap: number
  named: boolean
}

export interface RingPhoto {
  url: string
  name: string
  /** Its frame is in the color of the selected marker (the thumbnail mode). */
  selected: boolean
}

/** The group the thumbnails belong to: its point in the pane, and half the size of its circle. */
export interface RingGroup {
  x: number
  y: number
  /** 0 in the thumbnail mode (tz.md, § 4.8.3): the group is a thumbnail standing on its point. */
  radius: number
  /** Its element on the map; in the thumbnail mode hidden while its photos turn in its place. */
  icon: HTMLElement
}

interface Card {
  el: HTMLElement
  name: HTMLElement
  /** The picture as shown, px; null — it has not come yet. */
  size: { w: number; h: number } | null
  /** Width of the name, px. */
  nameWidth: number
}

const ease = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2)
const easeOut = (t: number): number => 1 - (1 - t) ** 3

/** Thumbnails of the photos of a group on the map while the mouse is on it (tz.md, § 4.8.2.1). */
export class GroupRing {
  private frame = 0
  private box: HTMLElement | null = null
  private hidden: HTMLElement | null = null
  private readonly overMarker: Look
  private readonly asThumb: Look

  /**
   * The longer side of the current thumbnail: `hoverSize` — over a marker, as over a single one;
   * `thumbSize` — in the thumbnail mode, as the thumbnail of the group itself.
   */
  constructor(
    private readonly pane: HTMLElement,
    hoverSize: number,
    thumbSize: number
  ) {
    this.overMarker = { size: hoverSize, frame: 3, gap: 3, named: true }
    this.asThumb = { size: thumbSize, frame: 2, gap: 7, named: false }
  }

  /** How far the thumbnails reach from the edge of the group, px. */
  get reach(): number {
    const { gap, frame, size } = this.overMarker
    return gap + 2 * frame + size + NAME
  }

  /** `down` — the current photo stands under the group (no room above). */
  show(group: RingGroup, photos: readonly RingPhoto[], down: boolean): void {
    this.hide()
    if (photos.length > 1) this.start(group, photos, down)
  }

  hide(): void {
    cancelAnimationFrame(this.frame)
    this.hidden?.classList.remove('turning')
    this.hidden = null
    const box = this.box
    this.box = null
    if (!box) return
    box.style.opacity = '0'
    window.setTimeout(() => box.remove(), FADE)
  }

  private start(group: RingGroup, photos: readonly RingPhoto[], down: boolean): void {
    const thumbs = group.radius === 0
    const look = thumbs ? this.asThumb : this.overMarker
    const box = document.createElement('div')
    box.className = thumbs ? 'group-ring thumbs' : 'group-ring'
    box.style.left = `${group.x}px`
    box.style.top = `${group.y}px`
    box.style.setProperty('--hover-size', `${look.size}px`)
    box.style.transition = `opacity ${FADE}ms`
    // The group's own circle over the thumbnails that go under it; in the thumbnail mode — its
    // number, at the corner of the current photo.
    const mark = document.createElement('div')
    mark.className = `${thumbs ? 'photo-thumb' : 'photo-cluster'}${group.icon.classList.contains('selected') ? ' selected' : ''} ring-group`
    mark.innerHTML = thumbs ? (group.icon.querySelector('.pt-count')?.outerHTML ?? '') : group.icon.innerHTML
    box.append(mark)
    this.pane.append(box)
    this.box = box

    const cards = new Map<number, Card>()
    const still = lessMotion()
    const { hold, move } = ringTiming(photos.length)
    const began = performance.now()
    /** The current photo, counted on without going back to 0, and since when it is current. */
    let step = 0
    let since = began + (still ? 0 : APPEAR)

    const draw = (now: number): void => {
      if (this.box !== box) return
      let turn = step
      const waited = now - since - hold
      // The next photo has no picture yet (a folder just opened): it is waited for.
      if (waited > 0 && cards.get((step + 1) % photos.length)?.size) {
        const t = still ? 1 : Math.min(1, waited / move)
        turn = step + ease(t)
        if (t === 1) {
          step++
          since = now
        }
      } else if (waited > 0) since = now - hold

      const grown = still ? 1 : easeOut(Math.min(1, Math.max(0, now - began) / APPEAR))
      const seen = new Set<number>()
      const corner = { x: 0, y: 0 }
      for (const p of ringPlaces(turn, photos.length)) {
        seen.add(p.index)
        let card = cards.get(p.index)
        if (!card) {
          card = this.card(photos[p.index]!, look)
          cards.set(p.index, card)
          box.append(card.el)
          card.nameWidth = card.name.offsetWidth
        }
        const s = card.el.style
        if (!card.size) {
          s.visibility = 'hidden'
          continue
        }
        s.visibility = ''
        // Only the current photo is named: the line of the name closes as it goes away.
        const named = look.named ? Math.max(0, 1 - Math.abs(p.offset) * 1.5) : 0
        const width = card.size.w + Math.max(0, card.nameWidth - card.size.w) * named
        const height = 2 * look.frame + card.size.h + NAME * named
        s.width = `${width.toFixed(1)}px`
        card.name.style.height = `${(NAME * named).toFixed(1)}px`
        card.name.style.opacity = named.toFixed(3)
        // In the thumbnail mode the first photo already stands there; the others come out of the point.
        const out = thumbs && p.offset === 0 ? 1 : grown
        const x = p.x * look.size * HALF_WIDTH * out
        const y = p.up * (group.radius + look.gap + height / 2) * out * (down ? 1 : -1)
        s.transform = `translate(${x.toFixed(2)}px, ${y.toFixed(2)}px) translate(-50%, -50%) scale(${(p.scale * (0.1 + 0.9 * out)).toFixed(4)})`
        s.zIndex = String(Math.round(1000 - Math.abs(p.offset) * 100))
        s.filter = `brightness(${p.light.toFixed(3)})`
        if (!thumbs) continue
        // No circle to go under: the smallest fade at the point.
        s.opacity = Math.min(1, (p.scale - 0.1) * 12).toFixed(3)
        // The corner passes from one photo to the next with the turn, whatever their proportions.
        const part = Math.max(0, 1 - Math.abs(p.offset))
        corner.x += part * (card.size.w / 2 + look.frame)
        corner.y -= part * (look.gap + height)
        if (p.offset === 0 && !this.hidden) {
          this.hidden = group.icon
          group.icon.classList.add('turning')
        }
      }
      if (thumbs) {
        mark.style.transform = `translate(${corner.x.toFixed(2)}px, ${corner.y.toFixed(2)}px)`
        mark.style.visibility = this.hidden ? '' : 'hidden'
      }
      for (const [index, card] of cards) {
        if (seen.has(index)) continue
        card.el.remove()
        cards.delete(index)
      }
      this.frame = requestAnimationFrame(draw)
    }
    draw(began)
  }

  private card(photo: RingPhoto, look: Look): Card {
    const el = document.createElement('div')
    el.className = photo.selected ? 'ring-card selected' : 'ring-card'
    const img = document.createElement('img')
    img.alt = ''
    const name = document.createElement('div')
    name.className = 'ring-name'
    name.textContent = photo.name
    el.append(img, name)
    const card: Card = { el, name, size: null, nameWidth: 0 }
    img.addEventListener(
      'load',
      () => {
        const k = Math.min(1, look.size / img.naturalWidth, look.size / img.naturalHeight)
        card.size = { w: Math.round(img.naturalWidth * k), h: Math.round(img.naturalHeight * k) }
        img.style.width = `${card.size.w}px`
        img.style.height = `${card.size.h}px`
      },
      { once: true }
    )
    img.addEventListener(
      'error',
      () => {
        const ph = document.createElement('div')
        ph.className = 'ring-placeholder'
        ph.innerHTML = FILE_SVG
        img.replaceWith(ph)
        card.size = { w: look.size, h: look.size * (look.named ? 1 : 0.75) }
      },
      { once: true }
    )
    img.src = photo.url
    return card
  }
}
