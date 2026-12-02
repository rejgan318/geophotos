// Records illustrations of the catalog (docs/illustrations.md) and makes their WebM and WebP:
//   node scripts/illustrations/record.mjs [name …]   (no names — all of scenes/catalog.mjs)
// While it runs the mouse moves by itself: do not touch the computer.
import { join } from 'node:path'
import { openStudio, startRobot, bringToFront, startRecording, closeStudio, screenPoint, pageRect, exportClip, WORK } from './studio.mjs'
import { SCENES } from './scenes/catalog.mjs'

export async function recordScene(name) {
  const scene = SCENES[name]
  if (!scene) throw new Error(`no scene ${name}`)
  const s = await openStudio({ width: 1120, height: 700, prepare: scene.prepare })
  const robot = startRobot()
  const raw = join(WORK, `${name}.raw.mkv`)
  try {
    const ctx = { ...s, robot, at: (p) => screenPoint(s, p) }
    await scene.setup(ctx)
    await robot.move(ctx.at({ x: 1100, y: 10 }), 50)
    await bringToFront(s, robot)
    const rec = startRecording(pageRect(s), raw)
    try {
      await scene.act(ctx)
    } finally {
      await rec.stop()
    }
  } finally {
    robot.close()
    closeStudio(s)
  }
  return exportClip(raw, name)
}

const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(SCENES)
for (const n of names) {
  try {
    console.log('ok', n, await recordScene(n))
  } catch (e) {
    console.log('FAILED', n, String(e?.message ?? e).split('\n')[0])
  }
}
