// Illustration 13 (docs/illustrations.md): the photo of the tower, placed on the tower itself, is moved
// to where it was taken from; Alt+drag shows where the camera looked, a little to the side at first;
// the handle at the end of the sector puts it onto the tower.
import { join } from 'node:path'
import { openStudio, tilesLoaded, mapPoint, screenPoint, startRobot, startRecording, bringToFront, showKey, placePhoto, closeStudio, WORK } from '../studio.mjs'

export const name = 'direction'
/** Where illustration 1 placed the photo (its view showed 48.858264, 2.294490). */
const TOWER = { lat: 48.858264, lon: 2.29449 }
/** Where the photo was taken from: on the axis of the Champ de Mars, south-east of the tower. */
const DIST = Number(process.env.DIST ?? 135)
const BEARING = 133
const SPOT = {
  lat: TOWER.lat + (DIST * Math.cos((BEARING * Math.PI) / 180)) / 111320,
  lon: TOWER.lon + (DIST * Math.sin((BEARING * Math.PI) / 180)) / (111320 * Math.cos((TOWER.lat * Math.PI) / 180))
}
const ZOOM = 18

async function zoomTo(page, z) {
  for (;;) {
    const { zoom } = await mapPoint(page, TOWER.lat, TOWER.lon)
    if (zoom === z) break
    await page.click(zoom > z ? '.leaflet-control-zoom-out' : '.leaflet-control-zoom-in')
    await page.waitForTimeout(500)
    await tilesLoaded(page, 200)
  }
}

/** Drags the map with page events so that the place comes to the given page point; the drags start
 * in the middle of the map and are at most 200 px, so they never begin outside it. */
async function panTo(page, place, to) {
  const c = { x: 560, y: 280 }
  for (let i = 0; i < 40; i++) {
    const p = await mapPoint(page, place.lat, place.lon)
    const dx = to.x - p.x, dy = to.y - p.y
    if (Math.hypot(dx, dy) < 2) return
    const k = Math.min(1, 200 / Math.hypot(dx, dy))
    await page.mouse.move(c.x, c.y)
    await page.mouse.down()
    await page.mouse.move(c.x + dx * k, c.y + dy * k, { steps: 8 })
    await page.mouse.up()
    await page.waitForTimeout(150)
  }
  throw new Error('the map did not pan')
}

/**
 * `onlyMove` — illustration 4 "fixing the place", from the same start: the marker dragged to the spot,
 * Ctrl+Z puts it back on the tower, the thumbnail dropped on the spot does the same as the drag.
 */
export async function record(out = join(WORK, `${name}.raw.mkv`), { onlyMove = false } = {}) {
  // The photo of the tower is already on the tower: the point it got in illustration 1.
  const s = await openStudio({ width: 1120, height: 700, prepare: (demo) => placePhoto(join(demo, 'IMG_6058.jpg'), TOWER.lat, TOWER.lon) })
  const { page } = s
  const robot = startRobot()
  try {
    await tilesLoaded(page, 500)
    const at = (p) => screenPoint(s, p)
    // The view: the tower and the spot, the middle between them in the middle of the map.
    await zoomTo(page, 13)
    const mid = { lat: (TOWER.lat + SPOT.lat) / 2, lon: (TOWER.lon + SPOT.lon) / 2 }
    const center = { x: 560, y: 280 }
    await panTo(page, mid, center)
    await zoomTo(page, ZOOM)
    await panTo(page, mid, center)
    await page.locator('#work .thumb').last().click()
    await page.mouse.move(1000, 100)
    await tilesLoaded(page, 1000)
    const tower = await mapPoint(page, TOWER.lat, TOWER.lon)
    const spot = await mapPoint(page, SPOT.lat, SPOT.lon)
    // Beside the tower, across the line of sight, for the first, not quite right direction.
    const dx = tower.x - spot.x, dy = tower.y - spot.y, len = Math.hypot(dx, dy)
    const aside = { x: tower.x - (dy / len) * 70, y: tower.y + (dx / len) * 70 }
    const pin = (p) => ({ x: p.x, y: p.y - 14 })
    await robot.move(at({ x: 900, y: 120 }), 50)
    const rect = { x: Math.round(s.content.x * s.scale), y: Math.round(s.content.y * s.scale), w: Math.round(s.content.width * s.scale), h: Math.round(s.content.height * s.scale) }
    await bringToFront(s, robot)
    const rec = startRecording(rect, out)
    // A moment to see the marker standing on the tower.
    await robot.wait(onlyMove ? 500 : 900)
    if (onlyMove) {
      // Illustration 4: the marker dragged, Ctrl+Z puts it back, the thumbnail dropped there instead.
      // The hand slipped: the marker lands in the pond beside the tower.
      const pond = { x: tower.x - 181, y: tower.y + 121 }
      await robot.move(at(pin(tower)), 250)
      await robot.down()
      await robot.move(at({ x: tower.x - 4, y: tower.y - 10 }), 50)
      await robot.move(at(pin(pond)), 400)
      await robot.up()
      await robot.wait(150)
      await robot.move(at({ x: pond.x + 90, y: pond.y + 60 }), 200)
      await robot.wait(250)
      // Keys to the map, not to the search field.
      await page.evaluate(() => document.activeElement?.blur())
      await showKey(page, 'Ctrl + Z', false)
      await robot.wait(100)
      await showKey(page, 'Ctrl + Z', true)
      await robot.key('ctrl', 'down'); await robot.key('z', 'down'); await robot.key('z', 'up')
      // The drawn keys stay pressed a little longer than a real press: to be read, not only seen.
      await robot.wait(350)
      await robot.key('ctrl', 'up')
      await showKey(page, 'Ctrl + Z', false)
      await robot.wait(550)
      await showKey(page, 'Ctrl + Z', null)
      const thumb = await page.locator('#work .thumb').last().boundingBox()
      const th = { x: thumb.x + thumb.width / 2, y: thumb.y + thumb.height / 2 }
      await robot.move(at(th), 400)
      await robot.down()
      await robot.move(at({ x: th.x + 6, y: th.y - 12 }), 60)
      await robot.move(at(spot), 600)
      await robot.wait(100)
      await robot.up()
      await robot.wait(150)
      await robot.move(at({ x: spot.x + 150, y: spot.y + 50 }), 250)
      await robot.wait(800)
      await rec.stop()
      return out
    }
    // The marker from the tower to where the photo was taken.
    await robot.move(at(pin(tower)), 300)
    await robot.down()
    await robot.move(at({ x: tower.x + 4, y: tower.y - 10 }), 60)
    await robot.move(at(pin(spot)), 640)
    await robot.up()
    await robot.wait(500)
    // Alt + drag from the marker: the sector follows the mouse; released a little beside the tower.
    await robot.front()
    await showKey(page, 'Alt', false)
    await robot.wait(120)
    await showKey(page, 'Alt', true)
    await robot.key('alt', 'down')
    await robot.down()
    await robot.move(at(aside), 800)
    await robot.up()
    await robot.key('alt', 'up')
    await showKey(page, 'Alt', false)
    await robot.wait(120)
    await showKey(page, 'Alt', null)
    // The button is released: the cursor steps off the end of the sector, so this is seen.
    await robot.wait(150)
    const off = { x: aside.x + (aside.x - spot.x) * 0.15, y: aside.y + (aside.y - spot.y) * 0.15 }
    await robot.move(at(off), 250)
    await robot.wait(250)
    // The handle at the end of the sector onto the tower.
    await robot.move(at(aside), 200)
    await robot.wait(100)
    await robot.down()
    await robot.move(at(tower), 400)
    await robot.up()
    await robot.wait(150)
    await robot.move(at({ x: spot.x + 170, y: spot.y + 40 }), 300)
    await robot.wait(1200)
    await rec.stop()
    return out
  } finally {
    robot.close()
    closeStudio(s)
  }
}

if (process.argv[1]?.endsWith('direction.mjs')) console.log(await record())
