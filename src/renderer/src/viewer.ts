import type { Translate } from '@shared/i18n'
import { fullUrl, liveUrl, thumbUrl, videoUrl, type VideoSound } from '@shared/ipc'
import type { Photo } from '@shared/photo'
import { addressText, altitudeText } from '@shared/photo'
import { clampZoom, doubleClickWidth, fitWidth, maxWidth, zoomAt, type Point, type Size, type Zoom } from '@shared/photo-zoom'
import { nameLine, photoCoords } from './describe'
import { FILE_SVG } from './icons'

/** One step of «+» / «−» in the photo view. */
const KEY_STEP = Math.SQRT2

/** After this long of playing, s, a video whose sound is not decoded at all is taken for one without it. */
const SOUND_CHECK = 0.7

/** How far Ctrl + an arrow moves the zoomed photo: a quarter of the view, as the map (§ 4.4.1). */
const PAN_STEP = 0.25

/**
 * The full image of the current photo (tz.md, § 4.14.1 «Увеличение в просмотре фото»): not asked
 * for yet, on its way, there is none better than the photo view's image, or shown.
 */
type Full = 'unknown' | 'loading' | 'none' | 'loaded'

/**
 * Photo view (tz.md, § 4.14): the current photo in place of the map, fitted whole, with the
 * file name and shooting date. The strip and the status bar stay; ← → change the photo.
 * Zoom (§ 4.14.1): the wheel at the cursor, «+» / «−» at the centre, a double click — fitted ↔ 100 %;
 * the zoomed photo is moved by the mouse and Ctrl + arrows. When the image of the view is not
 * enough, the full one is loaded; meanwhile the view's image is shown enlarged.
 */
export class PhotoView {
  private readonly img: HTMLImageElement
  private readonly caption: HTMLElement
  private readonly placeholder: HTMLElement
  private readonly play: HTMLButtonElement
  private shownUrl = ''
  private photoId: number | null = null
  private generation = 0
  private video = false
  /** The natural size of the photo view's image (the fitted size comes from it). */
  private base: Size = { w: 0, h: 0 }
  /** The natural width of the full image; 0 — not known. */
  private fullWidth = 0
  private full: Full = 'unknown'
  /** The object URL of the full image shown, and of the one to free once the next is shown. */
  private fullObject = ''
  private zoom: Zoom = { w: 0, x: 0, y: 0 }
  /** The photo is fitted (not zoomed): a change of the view's size fits it anew. */
  private fitted = true
  /** The next `load` of the image is the full one replacing the view's image: the zoom stays. */
  private swapping = false
  private drag: { x: number; y: number } | null = null
  /** The player of the video shown (§ 4.14); null — a photo, or a video that does not play here. */
  private player: HTMLVideoElement | null = null
  /** Files are being written: where the video was stopped and whether it was playing. */
  private held: { time: number; playing: boolean } | null = null
  private videoVersion = 0

  constructor(
    private readonly el: HTMLElement,
    private readonly t: Translate,
    /** "Open in Player" of a video (§ 4.14). */
    onPlay: (id: number) => void,
    /** The sound of videos, kept between them and between runs (§ 4.14). */
    private sound: VideoSound,
    private readonly onSound: (sound: VideoSound) => void
  ) {
    this.img = document.createElement('img')
    this.img.alt = ''
    this.img.draggable = false
    this.caption = document.createElement('div')
    this.caption.className = 'viewer-caption'
    this.placeholder = document.createElement('div')
    this.placeholder.className = 'viewer-placeholder'
    this.placeholder.hidden = true
    this.play = document.createElement('button')
    this.play.className = 'viewer-play'
    this.play.textContent = t('viewer.openInPlayer')
    this.play.hidden = true
    this.play.addEventListener('click', () => {
      if (this.photoId !== null) onPlay(this.photoId)
    })
    el.append(this.img, this.placeholder, this.caption, this.play)
    this.img.addEventListener('load', () => {
      this.img.hidden = false
      this.placeholder.hidden = true
      if (this.swapping) {
        // The full image in place of the view's one: the same place on the screen, sharper.
        this.swapping = false
        this.apply(false)
        return
      }
      this.base = { w: this.img.naturalWidth, h: this.img.naturalHeight }
      this.fit()
      this.freeFull()
    })
    this.img.addEventListener('error', () => {
      this.swapping = false
      this.img.hidden = true
      this.placeholder.hidden = false
    })
    new ResizeObserver(() => {
      if (this.fitted) this.fit()
      else {
        this.zoom = clampZoom(this.zoom, this.aspect(), this.viewSize())
        this.apply(false)
      }
    }).observe(el)
    el.addEventListener('wheel', (e) => this.onWheel(e), { passive: false })
    el.addEventListener('dblclick', (e) => void this.onDoubleClick(e))
    el.addEventListener('mousedown', (e) => this.onMouseDown(e))
    window.addEventListener('mousemove', (e) => this.onMouseMove(e))
    window.addEventListener('mouseup', () => this.endDrag())
  }

  get visible(): boolean {
    return !this.el.hidden
  }

  /** Whether the photo can be zoomed now: a photo is shown (not a video, not its live video playing). */
  get zoomable(): boolean {
    return (
      this.visible &&
      this.photoId !== null &&
      !this.video &&
      !this.img.hidden &&
      this.base.w > 0 &&
      !this.el.querySelector('video.viewer-live')
    )
  }

  setVisible(on: boolean): void {
    this.el.hidden = !on
    if (!on) {
      this.stopLive()
      this.stopVideo()
      // Shown again: the video plays again, the photo is fitted again (§ 4.14.1).
      this.shownUrl = ''
      this.resetZoom()
    }
  }

  /** Shows a photo; the image is asked for only while the view is visible. */
  show(photo: Photo | null, generation: number): void {
    this.photoId = photo?.id ?? null
    this.generation = generation
    this.video = !!photo?.video
    if (!photo) {
      this.stopLive()
      this.stopVideo()
      this.play.hidden = true
      this.caption.replaceChildren()
      this.img.hidden = true
      this.img.removeAttribute('src')
      this.shownUrl = ''
      this.placeholder.hidden = true
      this.resetZoom()
      return
    }
    // Name and date (and a video's length); under them the coordinates with the altitude and the
    // address, if any (§ 4.14).
    const coords = photoCoords(photo, this.t) + (photo.altitude === null ? '' : ` · ${altitudeText(photo.altitude)}`)
    // The camera or phone (tz.md, 0.36.0): under the name, when the file names it.
    const lines = [nameLine(photo, this.t), ...(photo.camera ? [photo.camera] : []), coords]
    if (photo.address) lines.push(addressText(photo.address))
    this.caption.replaceChildren(
      ...lines.map((text) => {
        const div = document.createElement('div')
        div.textContent = text
        return div
      })
    )
    this.placeholder.innerHTML = FILE_SVG
    const name = document.createElement('span')
    name.textContent = photo.name
    this.placeholder.append(name)
    if (!this.visible) return
    const url = thumbUrl(generation, photo.id, true)
    if (url === this.shownUrl) return
    this.shownUrl = url
    this.stopLive()
    this.stopVideo()
    // "Open in Player" — only for what does not play here (§ 4.14); known once it is tried.
    this.play.hidden = true
    // Another photo: fitted, its own full image (§ 4.14.1).
    this.resetZoom()
    // The previous image stays until the next one is ready, so switching does not flash.
    this.img.src = url
    // A live photo plays its video once, muted, then the photo stays (tz.md, § 3.3.7).
    if (photo.live) this.playLive(liveUrl(generation, photo.id))
    if (photo.video) this.playVideo(photo.video.sound === true)
  }

  /**
   * Files are being written (§ 4.14): the video stops, then goes on from the same place — read
   * anew, as its own file may be another one now.
   */
  hold(on: boolean): void {
    const v = this.player
    if (on) {
      if (!v || this.held) return
      this.held = { time: v.currentTime, playing: !v.paused && !v.ended }
      v.pause()
    } else if (v && this.held && this.photoId !== null) {
      this.videoVersion++
      v.src = videoUrl(this.generation, this.photoId, this.videoVersion)
    }
  }

  /** «+» / «−» (§ 4.14.1): zoom at the centre of the view. */
  zoomStep(dir: 1 | -1): void {
    if (!this.zoomable) return
    this.zoomTo(this.zoom.w * KEY_STEP ** dir, { x: 0, y: 0 }, true)
  }

  /** Ctrl + arrows (§ 4.14.1): the zoomed photo moves as the map does — the view goes that way. */
  panStep(dx: -1 | 0 | 1, dy: -1 | 0 | 1): void {
    if (!this.zoomable || this.fitted) return
    const view = this.viewSize()
    this.zoom = clampZoom(
      { w: this.zoom.w, x: this.zoom.x - dx * view.w * PAN_STEP, y: this.zoom.y - dy * view.h * PAN_STEP },
      this.aspect(),
      view
    )
    this.apply(true)
  }

  private onWheel(e: WheelEvent): void {
    // Ctrl + wheel is the size of thumbnails elsewhere; here it is left alone.
    if (!this.zoomable || e.ctrlKey) return
    e.preventDefault()
    const lines = e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 40 : e.deltaMode === WheelEvent.DOM_DELTA_PAGE ? 400 : 1
    // About 1.3× a notch of the wheel.
    this.zoomTo(this.zoom.w * 2 ** ((-e.deltaY * lines) / 260), this.at(e), false)
  }

  /** A double click (§ 4.14.1): fitted ↔ 100 % at the point clicked; a small photo — twice as large. */
  private async onDoubleClick(e: MouseEvent): Promise<void> {
    if (!this.zoomable || e.target === this.play) return
    e.preventDefault()
    const at = this.at(e)
    if (!this.fitted) {
      this.zoomTo(0, at, true)
      return
    }
    // 100 % needs the photo's own size: the full image is asked for first.
    const id = this.photoId
    if (this.full === 'unknown' || this.full === 'loading') {
      this.el.classList.add('viewer-waiting')
      await this.loadFull()
      this.el.classList.remove('viewer-waiting')
      if (this.photoId !== id || !this.fitted) return
    }
    const fit = this.fitWidth()
    this.zoomTo(doubleClickWidth(fit, this.hundred()), at, true)
  }

  private onMouseDown(e: MouseEvent): void {
    if (e.button !== 0 || !this.zoomable || this.fitted || e.target === this.play) return
    e.preventDefault()
    this.drag = { x: e.clientX, y: e.clientY }
    this.el.classList.add('viewer-dragging')
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.drag) return
    const dx = e.clientX - this.drag.x
    const dy = e.clientY - this.drag.y
    this.drag = { x: e.clientX, y: e.clientY }
    this.zoom = clampZoom({ w: this.zoom.w, x: this.zoom.x + dx, y: this.zoom.y + dy }, this.aspect(), this.viewSize())
    this.apply(false)
  }

  private endDrag(): void {
    if (!this.drag) return
    this.drag = null
    this.el.classList.remove('viewer-dragging')
  }

  /** Zooms to the width `w` keeping the point `at` in place; within fitted … 400 %. */
  private zoomTo(w: number, at: Point, animate: boolean): void {
    const fit = this.fitWidth()
    if (fit <= 0) return
    this.zoom = zoomAt(this.zoom, w, at, fit, maxWidth(fit, this.hundred()), this.aspect(), this.viewSize())
    this.fitted = this.zoom.w <= fit + 0.5
    if (this.fitted) this.zoom = { w: fit, x: 0, y: 0 }
    this.apply(animate)
    // The view's image is not enough any more: the full one (§ 4.14.1).
    if (this.full === 'unknown' && this.zoom.w * devicePixelRatio > this.img.naturalWidth + 1) void this.loadFull()
  }

  /**
   * The width of 100 %: a pixel of the photo on a pixel of the screen. Until the full image is
   * known — that of the view's image.
   */
  private hundred(): number {
    return (this.full === 'loaded' ? this.fullWidth : this.base.w) / devicePixelRatio
  }

  /** Asks main for the full image once per photo and shows it in place of the view's image. */
  private async loadFull(): Promise<void> {
    if (this.full !== 'unknown') {
      while (this.full === 'loading') await new Promise((r) => setTimeout(r, 30))
      return
    }
    const id = this.photoId
    const url = this.shownUrl
    if (id === null) return
    this.full = 'loading'
    try {
      const res = await fetch(fullUrl(this.generation, id))
      if (res.status !== 200) throw new Error(String(res.status))
      const object = URL.createObjectURL(await res.blob())
      const probe = new Image()
      probe.src = object
      await probe.decode()
      if (this.photoId !== id || this.shownUrl !== url) {
        URL.revokeObjectURL(object)
        return
      }
      this.full = 'loaded'
      this.fullWidth = probe.naturalWidth
      this.freeFull()
      this.fullObject = object
      this.swapping = true
      this.img.src = object
    } catch {
      // 204: the view's image is all there is; an error — the view's image stays.
      if (this.photoId === id && this.shownUrl === url) this.full = 'none'
    }
  }

  private freeFull(): void {
    if (this.fullObject && this.img.src !== this.fullObject) {
      URL.revokeObjectURL(this.fullObject)
      this.fullObject = ''
    }
  }

  /** Back to fitted, the full image forgotten: another photo, or the view left. */
  private resetZoom(): void {
    this.full = 'unknown'
    this.fullWidth = 0
    this.swapping = false
    this.endDrag()
    this.fit()
  }

  private fit(): void {
    this.fitted = true
    this.zoom = { w: this.fitWidth(), x: 0, y: 0 }
    this.apply(false)
  }

  private fitWidth(): number {
    return fitWidth(this.base, this.viewSize())
  }

  private viewSize(): Size {
    return { w: this.el.clientWidth, h: this.el.clientHeight }
  }

  /** Height / width of the image shown (the full one may differ from the view's by a pixel). */
  private aspect(): number {
    const w = this.img.naturalWidth || this.base.w
    const h = this.img.naturalHeight || this.base.h
    return w > 0 ? h / w : 1
  }

  /** The mouse point relative to the centre of the view. */
  private at(e: MouseEvent): Point {
    const r = this.el.getBoundingClientRect()
    return { x: e.clientX - r.left - r.width / 2, y: e.clientY - r.top - r.height / 2 }
  }

  private apply(animate: boolean): void {
    const view = this.viewSize()
    const w = this.zoom.w
    const h = w * this.aspect()
    this.img.classList.toggle('viewer-animate', animate)
    this.img.style.width = `${w}px`
    this.img.style.height = `${h}px`
    this.img.style.left = `${(view.w - w) / 2 + this.zoom.x}px`
    this.img.style.top = `${(view.h - h) / 2 + this.zoom.y}px`
    this.el.classList.toggle('viewer-zoomed', !this.fitted)
  }

  /**
   * The video plays at once with its sound, in the player Chromium has (§ 4.14). What it cannot
   * open, or plays without the picture (old AVI, MPG, MJPEG), stays a still frame with "Open in
   * Player"; without the sound only (AC-3) — plays, with the button too.
   */
  private playVideo(hasSound: boolean): void {
    const v = document.createElement('video') as HTMLVideoElement & { webkitAudioDecodedByteCount?: number }
    this.player = v
    v.className = 'viewer-video'
    v.controls = true
    // The panel: play, time, seeking, volume, full screen — nothing else.
    v.setAttribute('controlslist', 'nodownload noplaybackrate noremoteplayback')
    v.disablePictureInPicture = true
    v.playsInline = true
    v.volume = this.sound.volume
    v.muted = this.sound.muted
    const failed = (): void => {
      if (this.player !== v) return
      this.stopVideo()
      this.play.hidden = false
    }
    v.addEventListener('error', failed)
    v.addEventListener('loadedmetadata', () => {
      if (this.player !== v) return
      if (!v.videoWidth) return failed()
      const held = this.held
      this.held = null
      if (held) v.currentTime = held.time
      if (!held || held.playing) void v.play().catch(() => {})
    })
    v.addEventListener('loadeddata', () => {
      if (this.player === v) this.el.classList.add('viewer-playing')
    })
    v.addEventListener('timeupdate', () => {
      if (this.player === v && hasSound && v.currentTime > SOUND_CHECK && v.webkitAudioDecodedByteCount === 0) this.play.hidden = false
    })
    v.addEventListener('volumechange', () => {
      if (this.player !== v || (v.volume === this.sound.volume && v.muted === this.sound.muted)) return
      this.sound = { volume: v.volume, muted: v.muted }
      this.onSound(this.sound)
    })
    v.src = videoUrl(this.generation, this.photoId!, this.videoVersion)
    this.el.insertBefore(v, this.caption)
  }

  private stopVideo(): void {
    const v = this.player
    this.player = null
    this.held = null
    this.el.classList.remove('viewer-playing')
    if (!v) return
    v.pause()
    v.remove()
    // The file is let go at once.
    v.removeAttribute('src')
    v.load()
  }

  private playLive(src: string): void {
    const v = document.createElement('video')
    v.className = 'viewer-live'
    v.muted = true
    v.playsInline = true
    v.src = src
    v.addEventListener('ended', () => v.remove())
    v.addEventListener('error', () => v.remove())
    this.el.insertBefore(v, this.caption)
    void v.play().catch(() => v.remove())
  }

  private stopLive(): void {
    this.el.querySelector('video.viewer-live')?.remove()
  }
}
