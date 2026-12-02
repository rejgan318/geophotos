import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { canShowOnMap, contextItems, dataItem, GRID_THUMB, nextGridThumb, validGridThumb } from '@shared/context-menu'

const on = (states: ReturnType<typeof contextItems>): string[] => states.filter((s) => s.enabled).map((s) => s.item)
const coords = { lat: 1, lon: 2 }

describe('context menu of a photo (tz.md, 0.34.0)', () => {
  it('a photo with coordinates, selected alone: everything is available', () => {
    const p = { coords }
    expect(on(contextItems(p, [p], false))).toEqual([
      'showOnMap', 'openGoogleMaps', 'setDirection', 'getAddress', 'getAltitude', 'copyCoords', 'pasteCoords', 'clearCoords', 'removeFromStrip', 'showInExplorer', 'openDefault'
    ])
  })

  it('a photo without coordinates: no Show on Map, Copy, Delete Coordinates', () => {
    const p = { coords: null }
    expect(on(contextItems(p, [p], false))).toEqual(['pasteCoords', 'removeFromStrip', 'showInExplorer', 'openDefault'])
  })

  it('while saving: no editing', () => {
    const p = { coords }
    expect(on(contextItems(p, [p], true))).toEqual(['showOnMap', 'openGoogleMaps', 'getAddress', 'getAltitude', 'copyCoords', 'showInExplorer', 'openDefault'])
  })

  it('several selected: no Set Direction — only the current one shows its sector (§ 4.21, 0.51.0)', () => {
    const p = { coords }
    expect(on(contextItems(p, [p, p], false))).not.toContain('setDirection')
    expect(on(contextItems(p, [p], false))).toContain('setDirection')
  })

  it('a track: only Show on Map, Take off the Strip, Explorer, default program', () => {
    const tr = { coords: null, track: true }
    expect(contextItems(tr, [tr], false).map((s) => s.item)).toEqual(['showOnMap', 'removeFromStrip', 'showInExplorer', 'openDefault'])
    expect(on(contextItems(tr, [tr], false))).toEqual(['showOnMap', 'removeFromStrip', 'showInExplorer', 'openDefault'])
  })
})

describe('address and altitude on command (tz.md, §§ 5.5, 5.6, 0.49.0)', () => {
  const addr = { country: 'C', countryCode: 'cc', state: '', city: 'X', location: '' }
  const a = { coords, address: addr, altitude: 120 }
  const b = { coords, address: null, altitude: null }
  const zero = { coords, address: null, altitude: 0 }
  const none = { coords: null, address: null, altitude: null }

  it('all selected with a point have it: Delete; some lack it: Get', () => {
    expect(dataItem('address', [a], false)).toEqual({ item: 'deleteAddress', enabled: true })
    expect(dataItem('address', [a, a], false)).toEqual({ item: 'deleteAddress', enabled: true })
    expect(dataItem('address', [a, b], false)).toEqual({ item: 'getAddress', enabled: true })
    expect(dataItem('address', [b], false)).toEqual({ item: 'getAddress', enabled: true })
    expect(dataItem('altitude', [a], false)).toEqual({ item: 'deleteAltitude', enabled: true })
    expect(dataItem('altitude', [a, b], false)).toEqual({ item: 'getAltitude', enabled: true })
  })

  it('an altitude of 0 is an altitude, as the mountain in the strip shows', () => {
    expect(dataItem('altitude', [zero], false)).toEqual({ item: 'deleteAltitude', enabled: true })
    expect(dataItem('altitude', [zero, b], false)).toEqual({ item: 'getAltitude', enabled: true })
  })

  it('photos without a point do not count; none with a point — Get, not available', () => {
    expect(dataItem('address', [a, none], false)).toEqual({ item: 'deleteAddress', enabled: true })
    expect(dataItem('address', [none], false)).toEqual({ item: 'getAddress', enabled: false })
  })

  it('while saving: Get stays, Delete waits', () => {
    expect(dataItem('address', [b], true)).toEqual({ item: 'getAddress', enabled: true })
    expect(dataItem('address', [a], true)).toEqual({ item: 'deleteAddress', enabled: false })
  })
})

describe('size of the thumbnails in the grid', () => {
  it('steps of 20 between 80 and 240; Ctrl+0 — 120', () => {
    expect(nextGridThumb(120, 1)).toBe(140)
    expect(nextGridThumb(120, -1)).toBe(100)
    expect(nextGridThumb(240, 1)).toBe(240)
    expect(nextGridThumb(80, -1)).toBe(80)
    expect(nextGridThumb(200, 0)).toBe(GRID_THUMB.normal)
  })

  it('from the state file: unknown values give the normal size', () => {
    expect(validGridThumb(160)).toBe(160)
    expect(validGridThumb(170)).toBe(120)
    expect(validGridThumb(400)).toBe(120)
    expect(validGridThumb('big')).toBe(120)
  })
})

describe('Show on Map with several selected (tz.md, § 4.4.2, 0.51.0)', () => {
  const p = { coords }
  const none = { coords: null }
  const tr = { coords: null, track: true }

  it('one selected: the current photo needs a point; a track is shown whole', () => {
    expect(canShowOnMap(p, [p])).toBe(true)
    expect(canShowOnMap(none, [none])).toBe(false)
    expect(canShowOnMap(tr, [tr])).toBe(true)
  })

  it('several: available while some of them has a point or is a track, whatever the current one', () => {
    expect(canShowOnMap(none, [none, p])).toBe(true)
    expect(canShowOnMap(none, [none, tr])).toBe(true)
    expect(canShowOnMap(none, [none, none])).toBe(false)
    expect(contextItems(none, [none, p], false)[0]).toEqual({ item: 'showOnMap', enabled: true })
  })
})

describe('access keys of the Edit menu and the photo context menu (tz.md, §§ 4.9, 4.19)', () => {
  // Get and Delete of one item are never shown together: one key for both.
  const edit = [['undo'], ['redo'], ['copyCoords'], ['pasteCoords'], ['clearCoords'], ['getAddress', 'deleteAddress'], ['getAltitude', 'deleteAltitude'], ['setDirection'], ['removeFromStrip'], ['selectAll'], ['findPlace']]
  const context = [['showOnMap'], ['openGoogleMaps'], ['setDirection'], ['getAddress', 'deleteAddress'], ['getAltitude', 'deleteAltitude'], ['copyCoords'], ['pasteCoords'], ['clearCoords'], ['removeFromStrip'], ['showInExplorer'], ['openDefault']]
  const key = (label: string): string => (/&([^&])/.exec(label)?.[1] ?? '').toLowerCase()

  for (const lang of ['en', 'ru', 'uk']) {
    const texts = JSON.parse(readFileSync(join(import.meta.dirname, `../../locales/${lang}.json`), 'utf8')) as Record<string, string>
    for (const [name, menu] of [['Edit', edit], ['context', context]] as const) {
      it(`${lang}: ${name} menu — every item has its own key`, () => {
        const keys = menu.map((group) => {
          const ks = new Set(group.map((item) => key(texts[`menu.${item}`]!)))
          expect(ks.size, group.join('/')).toBe(1)
          return [...ks][0]!
        })
        expect(keys.every((k) => k !== '')).toBe(true)
        expect(new Set(keys).size, keys.join(' ')).toBe(keys.length)
      })
    }
  }
})
