// The simplest case: a photo from the strip dropped onto its place on the map (the Eiffel Tower).
// Zoom stays below the easter eggs' threshold (EGG_ZOOM), so none is found in the recording.
import { join } from 'node:path'
import { openStudio, tilesLoaded, mapPoint, screenPoint, startRobot, startRecording, closeStudio, WORK } from '../studio.mjs'

export const name = 'photo-on-map'
const TOWER = { lat: 48.85826, lon: 2.2945 }
const FROM = 13
const TO = 15

async function zoomTo(page, z) {
  for (;;) {
    const { zoom } = await mapPoint(page, TOWER.lat, TOWER.lon)
    if (zoom === z) break
    await page.click(zoom > z ? '.leaflet-control-zoom-out' : '.leaflet-control-zoom-in')
    await page.waitForTimeout(400)
    await tilesLoaded(page, 200)
  }
}

export async function record(out = join(WORK, `${name}.raw.mkv`)) {
  const s = await openStudio({ width: 1120, height: 700 })
  const { page } = s
  try {
    await tilesLoaded(page, 500)
    const robot = startRobot()
    const at = (p) => screenPoint(s, p)
    // Warm the tiles of the closer view, so they do not load in the recording; then the overview.
    await zoomTo(page, FROM)
    let tower = await mapPoint(page, TOWER.lat, TOWER.lon)
    await robot.move(at(tower), 50)
    await robot.wheel(TO - FROM)
    await robot.wait(600)
    await tilesLoaded(page, 300)
    await robot.wheel(FROM - TO)
    await robot.wait(600)
    await robot.move(at({ x: 950, y: 150 }), 50)
    await tilesLoaded(page, 1000)
    const thumbs = await page.$$eval('#work .thumb', (els) => els.map((e) => {
      const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
    }))
    tower = await mapPoint(page, TOWER.lat, TOWER.lon)
    const rect = { x: Math.round(s.content.x * s.scale), y: Math.round(s.content.y * s.scale), w: Math.round(s.content.width * s.scale), h: Math.round(s.content.height * s.scale) }
    const rec = startRecording(rect, out)
    await robot.wait(900)
    // Closer: the wheel over the tower.
    await robot.move(at(tower), 800)
    await robot.wait(200)
    await robot.wheel(TO - FROM)
    await robot.wait(900)
    tower = await mapPoint(page, TOWER.lat, TOWER.lon)
    if (tower.zoom !== TO) throw new Error(`zoom ${tower.zoom}, not ${TO}`)
    // The photo from the strip onto the tower.
    const photo = thumbs[thumbs.length - 1]
    await robot.move(at(photo), 800)
    await robot.down()
    await robot.move(at({ x: photo.x + 6, y: photo.y - 12 }), 120)
    await robot.move(at(tower), 1100)
    await robot.wait(300)
    await robot.up()
    await robot.wait(500)
    await robot.move(at({ x: tower.x + 240, y: tower.y - 150 }), 700)
    await robot.wait(2400)
    await rec.stop()
    robot.close()
    return out
  } finally {
    closeStudio(s)
  }
}

if (process.argv[1]?.endsWith('photo-on-map.mjs')) console.log(await record())
