/**
 * Event animation (tz.md, § 4.22 "Анимация событий"): a badge that comes from an action comes to
 * life for a moment — in its colour, with its short joke, then quiet grey; the same on hovering the
 * badge itself. A marker that gets coordinates lands; one whose coordinates change slides there.
 * Only on an event, never in a loop; none when Windows asks for less animation.
 */

/** Badges that come to life; the video and live ones only on hovering (they come with the folder). */
export const ANIMATED_BADGES = '.badge-coords, .badge-address, .badge-altitude, .badge-modified, .badge-video:not(.badge-track)'

/** Hovering a badge this long plays its animation (a mouse passing by does not). */
const HOVER_DELAY_MS = 150
/** Several badges at once go as a wave: each this much after the one before, at most this many steps. */
const WAVE_STEP_MS = 35
const WAVE_STEPS = 15
/** A marker that lands or slides, ms (the CSS keeps the same). */
const MARKER_MS = 380

const CHECK_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>'

export function lessMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

let wave = 0
let waveReset = 0

/** Starts the animation of a badge again (the class off and on). */
function play(el: HTMLElement, delay: number): void {
  el.classList.remove('pop')
  el.style.removeProperty('--pop-delay')
  // Reading the layout restarts a CSS animation of the same name.
  void el.offsetWidth
  if (delay) el.style.setProperty('--pop-delay', `${delay}ms`)
  el.classList.add('pop')
}

/** Whether the element is seen inside the container (the strip scrolls; the rest is not animated). */
function seen(el: HTMLElement, container: HTMLElement): boolean {
  const a = el.getBoundingClientRect()
  const b = container.getBoundingClientRect()
  return a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom
}

/** A badge just come from an action: its animation, as part of a wave if others come with it. */
export function pop(el: HTMLElement, container: HTMLElement): void {
  if (lessMotion() || !seen(el, container)) return
  play(el, Math.min(wave, WAVE_STEPS) * WAVE_STEP_MS)
  wave++
  window.clearTimeout(waveReset)
  waveReset = window.setTimeout(() => (wave = 0), 100)
}

/** The pencil of a saved photo: a moment of a check mark, then gone. */
export function saved(el: HTMLElement): void {
  if (lessMotion()) {
    el.remove()
    return
  }
  el.innerHTML = CHECK_SVG
  el.classList.add('saved')
  window.setTimeout(() => el.remove(), 700)
}

/** Hovering a badge of the container plays its animation once per hover, with its tooltip. */
export function hoverBadges(container: HTMLElement): void {
  let timer = 0
  let over: Element | null = null
  container.addEventListener('mouseover', (e) => {
    const badge = (e.target as Element).closest?.(ANIMATED_BADGES) ?? null
    if (badge === over) return
    over = badge
    window.clearTimeout(timer)
    if (badge instanceof HTMLElement && !lessMotion()) timer = window.setTimeout(() => play(badge, 0), HOVER_DELAY_MS)
  })
  container.addEventListener('mouseleave', () => {
    over = null
    window.clearTimeout(timer)
  })
}

/** The drawn part of a marker icon (the pin's picture or the thumbnail with its tail). */
function face(icon: HTMLElement | undefined): HTMLElement | null {
  const el = icon?.firstElementChild
  return el instanceof HTMLElement || el instanceof SVGElement ? (el as HTMLElement) : null
}

/** A marker that has just got its coordinates lands on its point. */
export function land(icon: HTMLElement | undefined): void {
  const f = face(icon)
  if (!f || lessMotion()) return
  f.classList.remove('land')
  void f.getBoundingClientRect()
  f.classList.add('land')
  window.setTimeout(() => f.classList.remove('land'), MARKER_MS + 50)
}

/** A marker whose coordinates changed slides from where it stood (dx, dy — that place, px) to the new one. */
export function slide(icon: HTMLElement | undefined, dx: number, dy: number): void {
  const f = face(icon)
  if (!f || lessMotion()) return
  // The `translate` property, not `transform`: a thumbnail on the map has its own transform.
  f.style.transition = 'none'
  f.style.translate = `${dx}px ${dy}px`
  void f.getBoundingClientRect()
  f.style.transition = `translate ${MARKER_MS}ms ease-out`
  f.style.translate = ''
  window.setTimeout(() => {
    f.style.transition = ''
  }, MARKER_MS + 50)
}
