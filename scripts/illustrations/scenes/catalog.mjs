// Illustrations 5–17 of docs/illustrations.md (the scenarios of the batch, 2026-12-02). Each scene:
// `prepare` changes the demo copy before the program opens it, `setup` brings the window to its
// first frame (page events, not recorded), `act` is what the recording shows (the real mouse).
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  PLACES, EXIFTOOL, mapPoint, placeWalk, setView, thumbAt, drag, press, type, tilesLoaded, showKey
} from '../studio.mjs'

/** Thumbnails of the demo strip, by date: 0 track, 1 Louvre (placed), 2 arc, 3 chairs, 4 statue, 5 tower. */
const T = { track: 0, louvre: 1, arc: 2, chairs: 3, statue: 4, tower: 5 }

/** Native menus open at the cursor: where their items are, from it (DIP; measured on Windows 11). */
/** The cursor rests on a menu item before the click, so that its name can be read (ms). */
const READ_MENU = 700

const MENU = { assign: { x: 80, y: 27 }, getAddress: { x: 52, y: -255 }, getAltitude: { x: 52, y: -227 } }

/**
 * The street photo of № 20: the place of the address on its plate, and where the street sign and
 * the house number are in the photo (fractions of its width and height).
 */
const STREET = { address: "11 rue d'Orchampt, Paris", place: { lat: 48.886806, lon: 2.337117 }, sign: { x: 0.833, y: 0.394 }, number: { x: 0.2206, y: 0.6275 } }

/** The page point of a point of the photo shown in the photo view (fractions of the image). */
async function imagePoint(page, f) {
  return page.evaluate((f) => {
    const r = document.querySelector('#viewer img').getBoundingClientRect()
    return { x: r.x + r.width * f.x, y: r.y + r.height * f.y }
  }, f)
}

async function select(page, ...items) {
  await page.locator('#work .thumb').nth(items[0]).click()
  for (const i of items.slice(1)) await page.locator('#work .thumb').nth(i).click({ modifiers: ['Control'] })
}

/** Waits (in the recording) until the page meets the condition, at most `ms`. */
async function until(page, fn, arg, ms = 8000) {
  await page.waitForFunction(fn, arg, { timeout: ms })
}

export const SCENES = {
  // 5. Right click on the map → Assign Selected Photos.
  'assign-right-click': {
    setup: async ({ page }) => {
      await setView(page, PLACES.arc, 17)
      await select(page, T.arc)
      await setView(page, PLACES.arc, 17)
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(500)
      const arc = await mapPoint(page, PLACES.arc.lat, PLACES.arc.lon)
      await robot.move(at(arc), 500)
      await robot.wait(150)
      await robot.rclick()
      await robot.wait(600)
      await robot.move(at({ x: arc.x + MENU.assign.x, y: arc.y + MENU.assign.y }), 300)
      await robot.wait(READ_MENU)
      await robot.click()
      await robot.wait(300)
      await robot.move(at({ x: arc.x + 160, y: arc.y + 90 }), 300)
      await robot.wait(1000)
    }
  },

  // 6. Place search: Ctrl+F, the name, Enter; the photo dropped next to the mark lands on it.
  'find-place': {
    setup: async ({ page }) => {
      // The tiles of the found place first, so that they do not load in the recording.
      await setView(page, PLACES.tower, 17)
      await setView(page, PLACES.tower, 13, { x: 470, y: 300 })
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(400)
      await press(page, robot, 'Ctrl + F', ['ctrl', 'f'], { after: 200 })
      await type(robot, 'eiffel tower')
      await robot.wait(200)
      await robot.key('enter', 'down'); await robot.key('enter', 'up')
      // One result goes straight to the map; several are listed, the first lit — Enter takes it.
      await until(page, () => document.querySelectorAll('.search-results li').length > 0 || !!document.querySelector('.place-mark'))
      if (!(await page.$('.place-mark'))) {
        await robot.wait(400)
        await robot.key('enter', 'down'); await robot.key('enter', 'up')
        await until(page, () => !!document.querySelector('.place-mark'))
      }
      await robot.wait(900)
      await tilesLoaded(page, 0)
      const mark = await page.evaluate(() => {
        const r = document.querySelector('.place-mark').getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      })
      await drag(robot, at, await thumbAt(page, T.tower), { x: mark.x + 14, y: mark.y + 10 }, 700)
      await robot.wait(300)
      await robot.move(at({ x: mark.x + 170, y: mark.y + 80 }), 300)
      await robot.wait(1000)
    }
  },

  // 18. Trying the demo (FAQ "How do I try it?"): one photo is placed; three go onto the track with
  // one drop; the last one is found (Ctrl+F) and dropped on the mark. Illustrations 2 and 6 in a row.
  'try-demo': {
    setup: async ({ page }) => {
      // The tiles of the found place first, so that they do not load in the recording.
      await setView(page, PLACES.tower, 17)
      // Close enough for the three photos to land apart on the track, not in a group (author).
      await setView(page, { lat: 48.86517, lon: 2.32499 }, 17)
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(700)
      await robot.move(at(await thumbAt(page, T.arc)), 450)
      await robot.click()
      await robot.wait(150)
      await robot.move(at(await thumbAt(page, T.statue)), 400)
      await showKey(page, 'Shift', false)
      await robot.wait(100)
      await showKey(page, 'Shift', true)
      await robot.key('shift', 'down')
      await robot.click()
      await robot.wait(250)
      await robot.key('shift', 'up')
      await showKey(page, 'Shift', false)
      await robot.wait(200)
      await showKey(page, 'Shift', null)
      const line = await page.evaluate(() => {
        const p = document.querySelector('.leaflet-tracks-pane path.leaflet-interactive')
        const q = p.getPointAtLength(p.getTotalLength() * 0.55)
        const pt = new DOMPoint(q.x, q.y).matrixTransform(p.getScreenCTM())
        return { x: pt.x, y: pt.y }
      })
      await drag(robot, at, await thumbAt(page, T.chairs), line, 700, { approach: 300 })
      await robot.wait(300)
      await robot.move(at({ x: line.x + 200, y: line.y - 120 }), 300)
      await robot.wait(900)
      await press(page, robot, 'Ctrl + F', ['ctrl', 'f'], { after: 200 })
      await type(robot, 'eiffel tower', 45)
      await robot.wait(150)
      await robot.key('enter', 'down'); await robot.key('enter', 'up')
      await until(page, () => document.querySelectorAll('.search-results li').length > 0 || !!document.querySelector('.place-mark'))
      if (!(await page.$('.place-mark'))) {
        await robot.wait(300)
        await robot.key('enter', 'down'); await robot.key('enter', 'up')
        await until(page, () => !!document.querySelector('.place-mark'))
      }
      await robot.wait(800)
      const mark = await page.evaluate(() => {
        const r = document.querySelector('.place-mark').getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      })
      await drag(robot, at, await thumbAt(page, T.tower), { x: mark.x + 14, y: mark.y + 10 }, 650, { approach: 350 })
      await robot.wait(300)
      await robot.move(at({ x: mark.x + 170, y: mark.y + 80 }), 300)
      await robot.wait(1200)
    }
  },

  // 7. A photo dropped onto a photo with coordinates in the strip.
  'photo-on-photo': {
    setup: async ({ page }) => {
      await setView(page, PLACES.louvre, 16, { x: 560, y: 250 })
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(500)
      await drag(robot, at, await thumbAt(page, T.chairs), await thumbAt(page, T.louvre), 600)
      await robot.wait(300)
      await robot.move(at({ x: 700, y: 330 }), 300)
      await robot.wait(1100)
    }
  },

  // 9. Address and altitude for the selected photos; the cursor shows them on a thumbnail (author's
  // decision: no photo view at the end, it shows them too faintly).
  'address-altitude': {
    prepare: (demo) => placeWalk(demo),
    setup: async ({ page }) => {
      await setView(page, PLACES.tuileries, 16)
      await select(page, T.arc, T.chairs, T.statue)
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(400)
      const t = await thumbAt(page, T.chairs)
      for (const item of ['getAddress', 'getAltitude']) {
        await robot.move(at(t), 300)
        await robot.rclick()
        await robot.wait(450)
        await robot.move(at({ x: t.x + MENU[item].x, y: t.y + MENU[item].y }), 300)
        await robot.wait(READ_MENU)
        await robot.click()
        const badge = item === 'getAddress' ? '.badge-address' : '.badge-altitude'
        await robot.move(at({ x: t.x + 60, y: t.y - 140 }), 250)
        await until(page, (b) => document.querySelectorAll(`#work .thumb ${b}`).length >= 4, badge, 15000)
        await robot.wait(500)
      }
      // The finger points at what came: the house, then the mountain of a thumbnail — each with its
      // hint (the value itself).
      for (const b of ['.badge-address', '.badge-altitude']) {
        const r = await page.locator('#work .thumb').nth(T.chairs).locator(b).boundingBox()
        await robot.move(at({ x: r.x + r.width / 2, y: r.y + r.height / 2 }), 350)
        await robot.wait(1300)
      }
    }
  },

  // 10. Ctrl + a box on the map selects the photos, those in a group too.
  'box-select': {
    prepare: (demo) => placeWalk(demo),
    setup: async ({ page }) => {
      await setView(page, PLACES.tuileries, 15)
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(500)
      const c = await mapPoint(page, PLACES.tuileries.lat, PLACES.tuileries.lon)
      const a = { x: c.x - 90, y: c.y - 80 }, b = { x: c.x + 90, y: c.y + 70 }
      await robot.move(at(a), 450)
      await showKey(page, 'Ctrl', false)
      await robot.wait(100)
      await showKey(page, 'Ctrl', true)
      await robot.key('ctrl', 'down')
      await robot.wait(150)
      await robot.down()
      await robot.move(at(b), 700)
      await robot.up()
      await robot.key('ctrl', 'up')
      await showKey(page, 'Ctrl', false)
      await robot.wait(400)
      await showKey(page, 'Ctrl', null)
      await robot.move(at({ x: b.x + 120, y: b.y - 40 }), 300)
      await robot.wait(1200)
    }
  },

  // 11. The ring on the track; dropped beside it (within 24 px, SNAP_PX of map.ts), the photo lands right in it.
  'track-ring': {
    setup: async ({ page }) => {
      await setView(page, PLACES[6451], 17, { x: 600, y: 270 })
      await page.locator('#work .thumb').nth(T.statue).click()
      await setView(page, PLACES[6451], 17, { x: 600, y: 270 })
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(900)
      const ring = await mapPoint(page, PLACES[6451].lat, PLACES[6451].lon)
      await drag(robot, at, await thumbAt(page, T.statue), { x: ring.x + 15, y: ring.y + 10 }, 700)
      await robot.wait(300)
      await robot.move(at({ x: ring.x + 170, y: ring.y + 90 }), 300)
      await robot.wait(1000)
    }
  },

  // 12. The camera clock: the ring of the arc photo is far from where it was taken; Shift + drop there;
  // the others land right. With the times shifted the strip reads: 0 track, 1 arc, 2 chairs, 3 Louvre, 4 statue.
  'camera-clock': {
    prepare: (demo) => {
      // "The camera clock was 13 minutes behind": the photos of the walk are shifted back — so that
      // all three still fall within the track (the arc photo near its start, far from where it was taken).
      const files = [6419, 6423, 6451].map((n) => join(demo, `IMG_${n}.jpg`))
      const r = spawnSync(EXIFTOOL, ['-q', '-overwrite_original', '-AllDates-=0:0:0 0:13:0', ...files], { encoding: 'utf8' })
      if (r.status !== 0) throw new Error(`exiftool: ${r.stderr}`)
    },
    setup: async ({ page }) => {
      await setView(page, PLACES.tuileries, 17)
      await page.locator('#work .thumb').nth(1).click()
      await page.mouse.move(1110, 5)
      await page.waitForTimeout(800)
      await tilesLoaded(page, 500)
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(1000)
      const real = await mapPoint(page, PLACES[6419].lat, PLACES[6419].lon)
      const from = await thumbAt(page, 1)
      await robot.move(at(from), 400)
      await showKey(page, 'Shift', false)
      await robot.wait(100)
      await showKey(page, 'Shift', true)
      await robot.key('shift', 'down')
      await robot.down()
      await robot.move(at({ x: from.x + 6, y: from.y - 12 }), 60)
      await robot.move(at(real), 700)
      await robot.wait(100)
      await robot.up()
      await robot.key('shift', 'up')
      await showKey(page, 'Shift', false)
      await robot.wait(300)
      await showKey(page, 'Shift', null)
      // The question: Enter is its highlighted button (Yes).
      await robot.wait(1300)
      await robot.key('enter', 'down'); await robot.key('enter', 'up')
      await robot.wait(500)
      // The other two photos of the camera onto the track: each to its own place now.
      for (const i of [2, 4]) {
        const line = await page.evaluate(() => {
          const p = document.querySelector('.leaflet-tracks-pane path.leaflet-interactive')
          const q = p.getPointAtLength(p.getTotalLength() * 0.4)
          const pt = new DOMPoint(q.x, q.y).matrixTransform(p.getScreenCTM())
          return { x: pt.x, y: pt.y }
        })
        await drag(robot, at, await thumbAt(page, i), line, 600, { approach: 350 })
        await robot.wait(400)
      }
      await robot.move(at({ x: 900, y: 120 }), 300)
      await robot.wait(1000)
    }
  },

  // 19. The clock by a photo (tz.md, 9.3 «Поправка часов по снимку»): the camera stayed on another
  // time, 3 hours behind; a phone took the arc too and knows where. The strip is out of order: the
  // camera's photos come before the phone's. Shift + the camera's arc onto the phone's arc — the
  // photos of the same camera dim; Yes — the strip falls into order, the arc gets the place.
  // The strip: 0 Louvre, 1 arc, 2 chairs, 3 statue (camera, 09:…), 4 track, 5 phone arc, 6 tower.
  'clock-by-photo': {
    prepare: (demo) => {
      const camera = [6058, 6403, 6419, 6423, 6451].map((n) => join(demo, `IMG_${n}.jpg`))
      let r = spawnSync(EXIFTOOL, ['-q', '-overwrite_original', '-AllDates-=0:0:0 3:00:00', ...camera], { encoding: 'utf8' })
      if (r.status !== 0) throw new Error(`exiftool: ${r.stderr}`)
      // The phone's arc: the same picture, the phone's model and time, and its place.
      const phone = join(demo, 'IMG_20101015_122650.jpg')
      copyFileSync(join(demo, 'IMG_6419.jpg'), phone)
      r = spawnSync(EXIFTOOL, ['-q', '-overwrite_original', '-Make=Google', '-Model=Pixel 7', '-AllDates=2010:10:15 12:26:50', '-XMP:all=',
        `-GPSLatitude=${PLACES.arc.lat}`, '-GPSLatitudeRef=N', `-GPSLongitude=${PLACES.arc.lon}`, '-GPSLongitudeRef=E', phone], { encoding: 'utf8' })
      if (r.status !== 0) throw new Error(`exiftool: ${r.stderr}`)
    },
    setup: async ({ page }) => {
      await setView(page, PLACES.arc, 16)
      await page.locator('#work .thumb').nth(1).click()
      await page.mouse.move(1110, 5)
      await page.waitForTimeout(800)
      await tilesLoaded(page, 500)
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(900)
      const from = await thumbAt(page, 1)
      const to = await thumbAt(page, 5)
      await robot.move(at(from), 400)
      await showKey(page, 'Shift', false)
      await robot.wait(100)
      await showKey(page, 'Shift', true)
      await robot.key('shift', 'down')
      await robot.down()
      await robot.move(at({ x: from.x + 6, y: from.y - 12 }), 60)
      // Over the strip, slowly enough to see the photos of the same camera dim.
      await robot.move(at({ x: (from.x + to.x) / 2, y: from.y - 30 }), 600)
      await robot.wait(500)
      await robot.move(at(to), 500)
      await robot.wait(250)
      await robot.up()
      await robot.key('shift', 'up')
      await showKey(page, 'Shift', false)
      await robot.wait(300)
      await showKey(page, 'Shift', null)
      // The question: Enter is its highlighted button (Yes).
      await robot.wait(1700)
      await robot.key('enter', 'down'); await robot.key('enter', 'up')
      await robot.wait(400)
      await robot.move(at({ x: 900, y: 120 }), 400)
      await robot.wait(1600)
    }
  },

  // 14. Along the track line: the time and altitude; Space on the track: its summary and profile.
  'track-summary': {
    setup: async ({ page }) => {
      await setView(page, PLACES.tuileries, 16)
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(400)
      const pts = await page.evaluate(() => {
        const p = document.querySelector('.leaflet-tracks-pane path.leaflet-interactive')
        return [0.35, 0.45, 0.55, 0.62].map((k) => {
          const q = p.getPointAtLength(p.getTotalLength() * k)
          const pt = new DOMPoint(q.x, q.y).matrixTransform(p.getScreenCTM())
          return { x: pt.x, y: pt.y }
        })
      })
      await robot.move(at(pts[0]), 500)
      for (const p of pts.slice(1)) { await robot.move(at(p), 350); await robot.wait(150) }
      await robot.wait(300)
      await robot.move(at(await thumbAt(page, T.track)), 400)
      await robot.click()
      await robot.wait(200)
      await press(page, robot, 'Space', ['space'], { hold: 150, after: 100 })
      await robot.wait(1700)
      await press(page, robot, 'Space', ['space'], { hold: 150, after: 100 })
      await robot.wait(400)
    }
  },

  // 15. T: photo thumbnails on the map instead of markers, and back.
  'map-thumbnails': {
    prepare: (demo) => placeWalk(demo, { tower: true }),
    setup: async ({ page }) => {
      await setView(page, PLACES.tuileries, 16)
    },
    act: async ({ page, robot }) => {
      await robot.wait(500)
      await press(page, robot, 'T', ['t'], { hold: 200, after: 300 })
      await robot.wait(1400)
      await press(page, robot, 'T', ['t'], { hold: 200, after: 300 })
      await robot.wait(500)
    }
  },

  // 16. G: the grid over the window; Ctrl + wheel: larger; G: back to the map.
  'grid': {
    setup: async ({ page }) => {
      await setView(page, PLACES.tuileries, 16)
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(400)
      await press(page, robot, 'G', ['g'], { hold: 200, after: 300 })
      await robot.wait(500)
      await robot.move(at({ x: 560, y: 300 }), 300)
      await showKey(page, 'Ctrl', false)
      await robot.wait(100)
      await showKey(page, 'Ctrl', true)
      await robot.key('ctrl', 'down')
      // Ctrl held, the wheel: notch by notch much larger, then much smaller — the change is seen.
      await robot.wait(200)
      for (let i = 0; i < 4; i++) { await robot.wheel(1); await robot.wait(330) }
      await robot.wait(400)
      for (let i = 0; i < 6; i++) { await robot.wheel(-1); await robot.wait(330) }
      await robot.wait(300)
      await robot.key('ctrl', 'up')
      await showKey(page, 'Ctrl', false)
      await robot.wait(300)
      await showKey(page, 'Ctrl', null)
      await robot.wait(700)
      await press(page, robot, 'G', ['g'], { hold: 200, after: 300 })
      await robot.wait(500)
    }
  },

  // 17. Ctrl+A, then C: the map takes in all the photos.
  'all-on-map': {
    prepare: (demo) => placeWalk(demo, { tower: true }),
    setup: async ({ page }) => {
      // The same once with page keys, so that the tiles of the whole view are there; then back to the tower.
      await tilesLoaded(page, 300)
      await page.keyboard.press('Control+a')
      await page.keyboard.press('KeyC')
      await page.waitForTimeout(800)
      await tilesLoaded(page, 500)
      await page.locator('#work .thumb').nth(T.tower).click()
      await setView(page, PLACES.tower, 17)
    },
    act: async ({ page, robot }) => {
      await robot.wait(600)
      await press(page, robot, 'Ctrl + A', ['ctrl', 'a'], { after: 300 })
      await robot.wait(200)
      await press(page, robot, 'C', ['c'], { hold: 600, after: 900 })
      await robot.wait(1200)
    }
  },

  // 20. Street and house number (tz.md, 9.3 «Увеличение в просмотре фото»): the author's photo of a
  // street (not in the repository: its path in GEOPHOTOS_CLIP_STREET), without coordinates in the
  // copy. Space; the wheel at the street sign; a double click back; the wheel at the house number;
  // Space; Ctrl+F, the address; the photo dropped on the mark.
  'street-number': {
    prepare: (demo) => {
      const src = process.env.GEOPHOTOS_CLIP_STREET
      if (!src) throw new Error('GEOPHOTOS_CLIP_STREET: the path of the street photo')
      const file = join(demo, 'IMG_5735.jpg')
      copyFileSync(src, file)
      const r = spawnSync(EXIFTOOL, ['-q', '-overwrite_original', '-gps:all=', '-XMP-exif:GPS*=', '-XMP-photoshop:City=', '-XMP-photoshop:State=',
        '-XMP-photoshop:Country=', '-XMP-iptcCore:Location=', '-XMP-iptcCore:CountryCode=', '-IPTC:City=', '-IPTC:Sub-location=',
        '-IPTC:Province-State=', '-IPTC:Country-PrimaryLocationCode=', '-IPTC:Country-PrimaryLocationName=', file], { encoding: 'utf8' })
      if (r.status !== 0) throw new Error(`exiftool: ${r.stderr || r.error}`)
    },
    setup: async ({ page }) => {
      // The tiles of the found place first, so that they do not load in the recording.
      await setView(page, STREET.place, 18)
      await setView(page, STREET.place, 17)
      await setView(page, STREET.place, 15)
      await setView(page, { lat: 48.874, lon: 2.322 }, 13)
      // The street photo is the earliest: first in the strip, before the track. Its image of the
      // photo view made beforehand (main keeps it), so that the view opens at once in the recording.
      await page.locator('#work .thumb').nth(0).click()
      await page.keyboard.press('Space')
      await page.waitForFunction(() => (document.querySelector('#viewer img')?.naturalWidth ?? 0) > 0)
      await page.keyboard.press('Space')
      await page.mouse.move(1110, 5)
      await page.waitForTimeout(400)
    },
    act: async ({ page, robot, at }) => {
      await robot.wait(500)
      await press(page, robot, 'Space', ['space'], { after: 300 })
      await until(page, () => {
        const i = document.querySelector('#viewer img')
        return !!i && i.naturalWidth > 0 && !i.hidden
      })
      await robot.wait(300)
      // The wheel at a point of the photo until the photo is `width` wide (the full image loads meanwhile).
      const zoomAt = async (f, width) => {
        await robot.move(at(await imagePoint(page, f)), 150)
        for (let n = 0; n < 10; n++) {
          if ((await page.evaluate(() => document.querySelector('#viewer img').getBoundingClientRect().width)) >= width) break
          await robot.wheel(1)
          await robot.wait(170)
        }
      }
      // A double click on the street sign: 100 % in one step, the sign stays under the cursor; then
      // the wheel, close enough for the house number too, which is smaller than the sign.
      await robot.move(at(await imagePoint(page, STREET.sign)), 450)
      await robot.wait(120)
      await robot.click()
      await robot.wait(60)
      await robot.click()
      await robot.wait(600)
      await zoomAt(STREET.sign, 3400)
      await robot.wait(1100)
      // To the house number at the same zoom: the photo dragged by the mouse, in strokes of at most
      // 900 px through the middle of the view, until the number is in the middle.
      const mid = await page.evaluate(() => {
        const r = document.querySelector('#viewer').getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      })
      const number = await imagePoint(page, STREET.number)
      const d = { x: mid.x - number.x, y: mid.y - number.y }
      const strokes = Math.ceil(Math.hypot(d.x, d.y) / 900)
      for (let i = 0; i < strokes; i++) {
        const sx = d.x / strokes, sy = d.y / strokes
        await robot.move(at({ x: mid.x - sx / 2, y: mid.y - sy / 2 }), i === 0 ? 350 : 250)
        await robot.down()
        await robot.move(at({ x: mid.x + sx / 2, y: mid.y + sy / 2 }), 500)
        await robot.wait(80)
        await robot.up()
      }
      await robot.wait(1200)
      await press(page, robot, 'Space', ['space'], { after: 300 })
      await robot.wait(250)
      await press(page, robot, 'Ctrl + F', ['ctrl', 'f'], { after: 200 })
      await type(robot, STREET.address)
      // Time to read what was typed.
      await robot.wait(700)
      await robot.key('enter', 'down'); await robot.key('enter', 'up')
      // One result goes straight to the map; several are listed, the first lit — Enter takes it.
      await until(page, () => document.querySelectorAll('.search-results li').length > 0 || !!document.querySelector('.place-mark'))
      if (!(await page.$('.place-mark'))) {
        await robot.wait(400)
        await robot.key('enter', 'down'); await robot.key('enter', 'up')
        await until(page, () => !!document.querySelector('.place-mark'))
      }
      await robot.wait(900)
      await tilesLoaded(page, 0)
      const mark = await page.evaluate(() => {
        const r = document.querySelector('.place-mark').getBoundingClientRect()
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
      })
      await drag(robot, at, await thumbAt(page, 0), { x: mark.x + 14, y: mark.y + 10 }, 700)
      await robot.wait(300)
      await robot.move(at({ x: mark.x + 170, y: mark.y + 80 }), 300)
      await robot.wait(900)
    }
  }
}
