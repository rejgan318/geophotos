// Tour card 11: photos dropped onto the track spread along it, each to its own place.
import { join } from 'node:path'
import { openStudio, tilesLoaded, screenPoint, startRobot, startRecording, showKey, closeStudio, WORK } from '../studio.mjs'

export const name = 'photos-on-track'

export async function record(out = join(WORK, `${name}.raw.mkv`)) {
  const s = await openStudio({ width: 1120, height: 700 })
  const { page } = s
  await tilesLoaded(page, 500)
  // One step closer: the track fills the frame and the photos land apart, not in a group.
  await page.click('.leaflet-control-zoom-in')
  await page.mouse.move(0, 0)
  await tilesLoaded(page, 1500)
  const thumbs = await page.$$eval('#work .thumb', (els) => els.map((e) => {
    const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
  }))
  const onTrack = await page.evaluate(() => {
    const p = document.querySelector('.leaflet-tracks-pane path.leaflet-interactive')
    const q = p.getPointAtLength(p.getTotalLength() * 0.55)
    const pt = new DOMPoint(q.x, q.y).matrixTransform(p.getScreenCTM())
    return { x: pt.x, y: pt.y }
  })
  const at = (p) => screenPoint(s, p)
  const robot = startRobot()
  await robot.move(at({ x: 900, y: 420 }), 50)
  const rect = { x: Math.round(s.content.x * s.scale), y: Math.round(s.content.y * s.scale), w: Math.round(s.content.width * s.scale), h: Math.round(s.content.height * s.scale) }
  const rec = startRecording(rect, out)
  await robot.wait(1000)
  // Three photos without coordinates: a click, then Shift+click.
  await robot.move(at(thumbs[2]), 700)
  await robot.down(); await robot.up()
  await robot.wait(300)
  await showKey(page, 'Shift', false)
  await robot.wait(200)
  await showKey(page, 'Shift', true)
  await robot.key('shift', 'down')
  await robot.move(at(thumbs[4]), 600)
  await robot.down(); await robot.up()
  await robot.key('shift', 'up')
  await showKey(page, 'Shift', false)
  await robot.wait(250)
  await showKey(page, 'Shift', null)
  await robot.wait(300)
  // Dragged from the strip onto the line.
  await robot.move(at(thumbs[3]), 500)
  await robot.down()
  await robot.move(at({ x: thumbs[3].x + 6, y: thumbs[3].y - 12 }), 120)
  await robot.move(at(onTrack), 1100)
  await robot.wait(350)
  await robot.up()
  await robot.wait(500)
  // Off the line, so its hint does not cover the result.
  await robot.move(at({ x: onTrack.x + 260, y: onTrack.y - 170 }), 700)
  await robot.wait(2600)
  await rec.stop()
  robot.close()
  closeStudio(s)
  return out
}

if (import.meta.main ?? process.argv[1]?.endsWith('photos-on-track.mjs')) console.log(await record())
