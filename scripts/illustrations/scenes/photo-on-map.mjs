// Illustration 1 (docs/illustrations.md): a photo from the strip dropped onto its place on the map.
// The overview of the city, the wheel brings the map closer to the tower, the photo of the tower goes
// onto it; at the end the mouse over the new marker shows its thumbnail.
import { join } from 'node:path'
import { openStudio, tilesLoaded, mapPoint, screenPoint, startRobot, startRecording, closeStudio, WORK } from '../studio.mjs'

export const name = 'photo-on-map'
const TOWER = { lat: 48.85826, lon: 2.2945 }
const FROM = 13
const TO = 17

/** Zoom by the buttons (before the recording). */
async function zoomTo(page, z) {
  for (;;) {
    const { zoom } = await mapPoint(page, TOWER.lat, TOWER.lon)
    if (zoom === z) break
    await page.click(zoom > z ? '.leaflet-control-zoom-out' : '.leaflet-control-zoom-in')
    await page.waitForTimeout(500)
    await tilesLoaded(page, 200)
  }
}

/** Zoom by the wheel over the tower, one notch at a time, until the given level. */
async function wheelTo(page, robot, at, z, ms = 550) {
  for (let i = 0; i < 8; i++) {
    const p = await mapPoint(page, TOWER.lat, TOWER.lon)
    if (p.zoom === z) return p
    await robot.move(at(p), 60)
    await robot.wheel(p.zoom < z ? 1 : -1)
    await robot.wait(ms)
  }
  throw new Error('the wheel did not reach the zoom')
}

export async function record(out = join(WORK, `${name}.raw.mkv`)) {
  const s = await openStudio({ width: 1120, height: 700 })
  const { page } = s
  const robot = startRobot()
  try {
    await tilesLoaded(page, 500)
    const at = (p) => screenPoint(s, p)
    // The large view of the photo once before the recording: then it opens at once, not black.
    const items = page.locator('#work .thumb')
    await items.last().click()
    await page.keyboard.press(' ')
    await page.waitForTimeout(1500)
    await page.keyboard.press(' ')
    await items.first().click()
    await page.waitForTimeout(500)
    // Warm the tiles of the closer views, so they do not load in the recording; then the overview.
    await zoomTo(page, FROM)
    // The tower a little left of the middle of the map, the track of the walk still in view.
    const t0 = await mapPoint(page, TOWER.lat, TOWER.lon)
    await page.mouse.move(t0.x, t0.y)
    await page.mouse.down()
    await page.mouse.move(470, 300, { steps: 15 })
    await page.mouse.up()
    await tilesLoaded(page, 300)
    await wheelTo(page, robot, at, TO)
    await tilesLoaded(page, 300)
    await wheelTo(page, robot, at, FROM)
    await robot.move(at({ x: 1000, y: 120 }), 50)
    await tilesLoaded(page, 1200)
    const thumbs = await page.$$eval('#work .thumb', (els) => els.map((e) => {
      const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    }))
    let tower = await mapPoint(page, TOWER.lat, TOWER.lon)
    const rect = { x: Math.round(s.content.x * s.scale), y: Math.round(s.content.y * s.scale), w: Math.round(s.content.width * s.scale), h: Math.round(s.content.height * s.scale) }
    const rec = startRecording(rect, out)
    await robot.wait(400)
    // Closer: the wheel over the tower.
    await robot.move(at(tower), 550)
    tower = await wheelTo(page, robot, at, TO, 200)
    await robot.wait(150)
    tower = await mapPoint(page, TOWER.lat, TOWER.lon)
    // The photo from the strip onto the tower.
    const photo = thumbs[thumbs.length - 1]
    await robot.move(at(photo), 500)
    await robot.down()
    await robot.move(at({ x: photo.x + 6, y: photo.y - 12 }), 80)
    await robot.move(at(tower), 700)
    await robot.wait(120)
    await robot.up()
    // The marker has landed: a moment to see it, the cursor moving off it.
    await robot.wait(250)
    await robot.move(at({ x: tower.x + 160, y: tower.y + 70 }), 300)
    await robot.wait(900)
    // Space: the photo large for a moment, Space again: back to the map.
    await s.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus())
    await robot.key('space', 'down'); await robot.key('space', 'up')
    await robot.wait(1100)
    await robot.key('space', 'down'); await robot.key('space', 'up')
    await robot.wait(700)
    await rec.stop()
    return out
  } finally {
    robot.close()
    closeStudio(s)
  }
}

if (process.argv[1]?.endsWith('photo-on-map.mjs')) console.log(await record())
