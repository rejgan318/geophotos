/** Help → Keyboard Shortcuts (F1): a window over the program; the list is in help-content.ts. */
import type { Translate } from '@shared/i18n'
import { SECTIONS, type Sample } from './help-content'
import { FAVORITE_SVG, pinSvg } from './icons'

/** The colours and the marker size things have on the map (from the settings), for the samples of the help. */
export interface MapLook {
  marker: string
  selected: string
  track: string
  /** Height of a photo pin, px (`map.markers.size`). */
  pinSize: number
}

/**
 * One scale for all the samples: they keep the sizes they have on the map to one another
 * (a pin of 28 px, rings of 26 px, the star of 22 px, a track line 4 px wide with its casing).
 */
const SCALE = 0.75

/** A thing of the map as it looks there, at SCALE. */
function sampleHtml(s: Sample, c: MapLook): string {
  const px = (n: number): string => `${Math.round(n * SCALE * 10) / 10}px`
  const pin = (color: string): string =>
    `<span class="help-pin" style="width:${px((c.pinSize * 24) / 34)};height:${px(c.pinSize)}">${pinSvg(color)}</span>`
  switch (s) {
    case 'pin':
      return pin(c.marker)
    case 'pinSelected':
      return pin(c.selected)
    case 'track': {
      // The line of track-layer.ts: 4 px with a dark casing 3 px wider, at the same scale.
      const d = 'M2 14C10 2 18 18 26 7s9-3 10-4'
      return (
        `<svg class="help-track" viewBox="0 0 38 20" style="width:${px(38)};height:${px(20)}" aria-hidden="true">` +
        `<path d="${d}" fill="none" stroke="#000" stroke-opacity="0.35" stroke-width="7" stroke-linecap="round"/>` +
        `<path d="${d}" fill="none" stroke="${c.track}" stroke-width="4" stroke-linecap="round"/></svg>`
      )
    }
    case 'hint':
      return `<span class="track-hint help-ring" style="--help-scale:${SCALE}"><div></div></span>`
    case 'mark':
      return `<span class="place-mark help-ring" style="--help-scale:${SCALE}"><div style="--mark:${c.marker}"></div></span>`
    case 'favorite':
      return `<span class="help-favorite" style="width:${px(22)};height:${px(22)}">${FAVORITE_SVG}</span>`
  }
}

/** "Ctrl+help.key.click" → "Ctrl+Click": parts that are text keys are translated. */
function keyLabel(key: string, t: Translate): string {
  return key
    .split('+')
    .map((part) => (part.startsWith('help.') ? t(part) : part))
    .join('+')
}

export class HelpView {
  private readonly el: HTMLElement

  constructor(t: Translate, look: MapLook) {
    this.el = document.createElement('div')
    this.el.className = 'overlay'
    this.el.hidden = true
    const box = document.createElement('div')
    box.className = 'overlay-box help-box'
    box.setAttribute('role', 'dialog')
    box.setAttribute('aria-label', t('help.title'))

    const head = document.createElement('div')
    head.className = 'overlay-head'
    const title = document.createElement('h2')
    title.textContent = t('help.title')
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'overlay-close'
    close.textContent = '×'
    close.title = t('help.close')
    close.addEventListener('click', () => this.hide())
    head.append(title, close)
    box.append(head)

    for (const section of SECTIONS) {
      const h = document.createElement('h3')
      h.textContent = t(section.title)
      const table = document.createElement('table')
      for (const row of section.rows) {
        const tr = document.createElement('tr')
        const left = document.createElement('td')
        if ('keys' in row) {
          if (row.gap) tr.className = 'help-gap'
          for (const [i, key] of row.keys.entries()) {
            if (i) left.append(' ')
            const kbd = document.createElement('kbd')
            kbd.textContent = keyLabel(key, t)
            left.append(kbd)
          }
        } else if ('action' in row) {
          left.textContent = t(row.action)
          left.className = 'help-action'
        } else {
          const sample = document.createElement('span')
          sample.className = 'help-sample'
          sample.innerHTML = sampleHtml(row.sample, look)
          left.append(sample)
        }
        const right = document.createElement('td')
        right.textContent = t(row.text)
        tr.append(left, right)
        table.append(tr)
      }
      box.append(h, table)
    }

    // The FAQ on GitHub, in the browser (tz.md, § 4.15, 0.50.0).
    const more = document.createElement('p')
    more.className = 'help-links'
    const faq = document.createElement('a')
    faq.href = '#'
    faq.textContent = t('help.faq')
    faq.addEventListener('click', (e) => {
      e.preventDefault()
      void window.geophotos.openAboutTarget('faq')
    })
    more.append(faq)
    box.append(more)

    this.el.append(box)
    // A click outside the box closes the help.
    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.hide()
    })
    document.body.append(this.el)
  }

  get visible(): boolean {
    return !this.el.hidden
  }

  /** ↑ ↓, PgUp PgDn, Home End, Space scroll the help as a page (the window takes the keys itself). */
  scrollByKey(key: string): void {
    const box = this.el.firstElementChild as HTMLElement | null
    if (!box) return
    const line = 40
    const page = box.clientHeight * 0.9
    const by: Record<string, number> = { ArrowDown: line, ArrowUp: -line, PageDown: page, PageUp: -page, ' ': page }
    if (key === 'Home') box.scrollTo({ top: 0 })
    else if (key === 'End') box.scrollTo({ top: box.scrollHeight })
    else if (by[key] !== undefined) box.scrollBy({ top: by[key] })
  }

  toggle(): void {
    this.el.hidden = !this.el.hidden
  }

  hide(): void {
    this.el.hidden = true
  }
}
