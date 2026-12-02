// The studio for illustration recordings (tz.md, 9.3 "Иллюстрации"): GeoPhotos on a copy of the
// demo folder with its own profile, the real mouse (robot.py) and the screen recorded by ffmpeg.
import { _electron } from 'playwright-core'
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createInterface } from 'node:readline'

export const ROOT = resolve(import.meta.dirname, '../..')
export const WORK = join(process.env.TEMP ?? ROOT, 'GeoPhotos-illustrations')
export const EXIFTOOL = process.env.EXIFTOOL ?? join(process.env.LOCALAPPDATA ?? '', 'Programs/ExifTool/ExifTool.exe')
export const FFMPEG = process.env.FFMPEG ?? 'C:/Programs/Service/ffmpeg/bin/ffmpeg.exe'
const PYTHON = process.env.PYTHON ?? join(process.env.LOCALAPPDATA ?? '', 'Programs/Python/Python314/python.exe')

/**
 * Starts GeoPhotos on a fresh copy of demo/ (`prepare` may change the copy first), English, the
 * window's content of the given size (DIP).
 */
export async function openStudio({ width, height, x = 120, y = 60, prepare }) {
  const demo = join(WORK, 'Demo')
  const profile = join(WORK, 'profile')
  // The program of the previous scene may still be letting its files go.
  for (let i = 0; ; i++) {
    try {
      rmSync(demo, { recursive: true, force: true })
      rmSync(profile, { recursive: true, force: true })
      break
    } catch (e) {
      if (i >= 20) throw e
      await new Promise((ok) => setTimeout(ok, 500))
    }
  }
  cpSync(join(ROOT, 'demo'), demo, { recursive: true })
  mkdirSync(profile, { recursive: true })
  writeFileSync(join(profile, 'settings.json'), JSON.stringify({ language: 'en' }))
  prepare?.(demo)
  // No easter eggs in the recordings (tz.md, 9.3).
  const app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`, demo], cwd: ROOT, env: { ...process.env, GEOPHOTOS_NO_EGGS: '1' } })
  const page = await app.firstWindow()
  const geo = await app.evaluate(({ BrowserWindow, screen }, b) => {
    const w = BrowserWindow.getAllWindows()[0]
    w.setContentBounds(b)
    w.setAlwaysOnTop(true)
    w.focus()
    return { content: w.getContentBounds(), scale: screen.getPrimaryDisplay().scaleFactor }
  }, { x, y, width, height })
  await page.waitForLoadState('domcontentloaded')
  return { app, page, ...geo }
}

/** Ends the program with all its processes, at once: the demo copy is thrown away, so no "save changes?" question. */
export function closeStudio(s) {
  spawnSync('taskkill', ['/T', '/F', '/PID', String(s.app.process().pid)], { stdio: 'ignore' })
}

/** Writes coordinates into a photo of the demo copy by ExifTool, before the program opens it. */
export function placePhoto(file, lat, lon) {
  const r = spawnSync(EXIFTOOL, ['-q', '-overwrite_original', `-GPSLatitude=${lat}`, '-GPSLatitudeRef=N', `-GPSLongitude=${lon}`, '-GPSLongitudeRef=E', file], { encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`exiftool: ${r.stderr || r.error}`)
}

/** Waits until the map has every tile it shows. */
export async function tilesLoaded(page, settle = 800) {
  await page.waitForFunction(() => {
    const t = [...document.querySelectorAll('img.leaflet-tile')]
    return t.length > 0 && t.every((i) => i.classList.contains('leaflet-tile-loaded'))
  }, null, { timeout: 30000 })
  await page.waitForTimeout(settle)
}

/** The map's zoom and the page point of a place, read from a loaded tile (the map object is not reachable). */
export async function mapPoint(page, lat, lon) {
  return page.evaluate(({ lat, lon }) => {
    // The level on top is the current zoom; the others are kept while the map zooms.
    const levels = [...document.querySelectorAll('.leaflet-tile-container')]
    const top = levels.sort((a, b) => Number(b.style.zIndex) - Number(a.style.zIndex))[0]
    const tile = [...top.querySelectorAll('img.leaflet-tile-loaded')].find((i) => /\/\d+\/\d+\/\d+/.test(i.src))
    const [z, x, y] = tile.src.match(/\/(\d+)\/(\d+)\/(\d+)/).slice(1).map(Number)
    const r = tile.getBoundingClientRect()
    const n = 2 ** z
    const gx = ((lon + 180) / 360) * n
    const s = Math.sin((lat * Math.PI) / 180)
    const gy = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n
    return { zoom: z, x: r.x + (gx - x) * r.width, y: r.y + (gy - y) * r.height }
  }, { lat, lon })
}

/**
 * Makes the window the one Windows sends keys to: a real click on its title bar (not recorded,
 * harmless). Windows does not let a program take the front by itself.
 */
export async function bringToFront(s, robot) {
  const b = await s.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBounds())
  await robot.move({ x: Math.round((b.x + b.width / 2) * s.scale), y: Math.round((b.y + 14) * s.scale) }, 50)
  await robot.down()
  await robot.up()
  await robot.wait(150)
  await robot.english()
}

/** Physical screen point of a point of the page (CSS pixels). */
export function screenPoint(s, p) {
  // The robot's mouse never leaves the window's page: a wrong point would click another program.
  if (!(p.x >= 0 && p.y >= 0 && p.x <= s.content.width && p.y <= s.content.height)) throw new Error(`point outside the window: ${p.x}, ${p.y}`)
  return { x: Math.round((s.content.x + p.x) * s.scale), y: Math.round((s.content.y + p.y) * s.scale) }
}

/** The robot: real mouse and keyboard. */
export function startRobot() {
  const py = spawn(PYTHON, ['-I', join(import.meta.dirname, 'robot.py')], { stdio: ['pipe', 'pipe', 'inherit'] })
  const lines = createInterface({ input: py.stdout })
  const waiting = []
  lines.on('line', (l) => waiting.shift()?.(l))
  const cmd = (c) => new Promise((ok, fail) => {
    waiting.push((l) => (l.startsWith('error') ? fail(new Error(l)) : ok()))
    py.stdin.write(c + '\n')
  })
  return {
    move: (p, ms = 600) => cmd(`move ${p.x} ${p.y} ${ms}`),
    down: () => cmd('down'),
    up: () => cmd('up'),
    rclick: async () => { await cmd('rdown'); await cmd('rup') },
    click: async () => { await cmd('down'); await cmd('up') },
    key: (k, state) => cmd(`key ${k} ${state}`),
    wheel: (n) => cmd(`wheel ${n}`),
    front: () => cmd('front'),
    english: () => cmd('english'),
    char: (c) => cmd(`char ${c === ' ' ? 'space' : c}`),
    /** Which window is in front: for checks. */
    fg: () => new Promise((ok) => { waiting.push(ok); py.stdin.write('fg\n') }),
    wait: (ms) => cmd(`wait ${ms}`),
    close: () => py.stdin.end()
  }
}

/** Records the screen rectangle (physical pixels) losslessly until stop() is called. */
export function startRecording(rect, file) {
  const r = { x: rect.x & ~1, y: rect.y & ~1, w: rect.w & ~1, h: rect.h & ~1 }
  const ff = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i',
    `ddagrab=framerate=30:draw_mouse=1:offset_x=${r.x}:offset_y=${r.y}:video_size=${r.w}x${r.h}`,
    '-vf', 'hwdownload,format=bgra', '-c:v', 'libx264rgb', '-preset', 'ultrafast', '-qp', '0', file],
    { stdio: ['pipe', 'inherit', 'inherit'] })
  const done = new Promise((ok) => ff.on('exit', ok))
  return { stop: async () => { ff.stdin.write('q'); await done } }
}

/** One frame of the screen rectangle (physical pixels), without the cursor, to a PNG. */
export async function grab(rect, file) {
  const r = { x: rect.x & ~1, y: rect.y & ~1, w: rect.w & ~1, h: rect.h & ~1 }
  const ff = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i',
    `ddagrab=framerate=10:draw_mouse=0:offset_x=${r.x}:offset_y=${r.y}:video_size=${r.w}x${r.h}`,
    '-vf', 'hwdownload,format=bgra', '-frames:v', '3', '-update', '1', file], { stdio: 'inherit' })
  await new Promise((ok) => ff.on('exit', ok))
  return file
}

/** A drawn key that is pressed in the recording (tz.md, the tour: names of keys are the same everywhere). */
export async function showKey(page, label, pressed) {
  await page.evaluate(({ label, pressed }) => {
    let k = document.getElementById('studio-key')
    if (!k) {
      k = document.createElement('div')
      k.id = 'studio-key'
      k.style.cssText = 'position:fixed;left:20px;bottom:190px;z-index:99999;padding:10px 22px;border-radius:9px;' +
        'font:600 22px Segoe UI,sans-serif;color:#eee;background:#3a3a3a;border:1px solid #666;' +
        'box-shadow:0 5px 0 #222,0 6px 12px rgba(0,0,0,.5);transition:transform .08s,box-shadow .08s,opacity .2s;opacity:0'
      document.body.append(k)
    }
    k.textContent = label
    k.style.opacity = pressed === null ? '0' : '1'
    k.style.transform = pressed ? 'translateY(4px)' : 'none'
    k.style.boxShadow = pressed ? '0 1px 0 #222,0 2px 6px rgba(0,0,0,.5)' : '0 5px 0 #222,0 6px 12px rgba(0,0,0,.5)'
  }, { label, pressed })
}

// ——— Helpers shared by the scenes ———

/** The rectangle of the window's page on the screen, physical pixels: what is recorded. */
export function pageRect(s) {
  return { x: Math.round(s.content.x * s.scale), y: Math.round(s.content.y * s.scale), w: Math.round(s.content.width * s.scale), h: Math.round(s.content.height * s.scale) }
}

/** Zoom by the buttons of the map (before a recording); `ref` is any place, to read the zoom. */
export async function zoomTo(page, z, ref = { lat: 48.86, lon: 2.33 }) {
  for (let i = 0; i < 20; i++) {
    const { zoom } = await mapPoint(page, ref.lat, ref.lon)
    if (zoom === z) return
    await page.click(zoom > z ? '.leaflet-control-zoom-out' : '.leaflet-control-zoom-in')
    await page.waitForTimeout(500)
    await tilesLoaded(page, 200)
  }
  throw new Error('zoom')
}

/**
 * Drags the map with page events so that the place comes to the given page point; the drags start
 * in the middle of the map and are at most 200 px, so they never begin outside it.
 */
export async function panTo(page, place, to = { x: 560, y: 280 }) {
  const c = { x: 560, y: 280 }
  for (let i = 0; i < 60; i++) {
    const p = await mapPoint(page, place.lat, place.lon)
    const dx = to.x - p.x, dy = to.y - p.y
    if (Math.hypot(dx, dy) < 3) return
    const k = Math.min(1, 200 / Math.hypot(dx, dy))
    await page.mouse.move(c.x, c.y)
    await page.mouse.down()
    await page.mouse.move(c.x + dx * k, c.y + dy * k, { steps: 12 })
    // A still moment before the release: no inertia carrying the map on after it.
    await page.waitForTimeout(120)
    await page.mouse.up()
    await page.waitForTimeout(250)
  }
  throw new Error('the map did not pan')
}

/** The view for a scene: the zoom, the place at the page point, the tiles loaded, the mouse off the page. */
export async function setView(page, place, zoom, to) {
  await tilesLoaded(page, 300)
  await zoomTo(page, Math.min(zoom, 13), place)
  await panTo(page, place, to)
  await zoomTo(page, zoom, place)
  await panTo(page, place, to)
  await page.mouse.move(1110, 5)
  await tilesLoaded(page, 800)
}

/** The middle of the strip thumbnail number i (0 is the track of the demo). */
export async function thumbAt(page, i) {
  const b = await page.locator('#work .thumb').nth(i).boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}

/** A real drag with the left button: from, a little off (the drag starts), to. */
export async function drag(robot, at, from, to, ms = 600, { approach = 400 } = {}) {
  await robot.move(at(from), approach)
  await robot.down()
  await robot.move(at({ x: from.x + 6, y: from.y - 12 }), 60)
  await robot.move(at(to), ms)
  await robot.wait(100)
  await robot.up()
}

/**
 * Keys pressed for real with their drawn keycap: shown, pressed, held a little longer than a real
 * press so that it can be read, released, gone. `keys` — robot key names, held in order.
 */
export async function press(page, robot, label, keys, { hold = 350, after = 500 } = {}) {
  await page.evaluate(() => {
    const a = document.activeElement
    if (a && a !== document.body && !a.closest('.search')) a.blur()
  })
  await showKey(page, label, false)
  await robot.wait(100)
  await showKey(page, label, true)
  for (const k of keys) await robot.key(k, 'down')
  await robot.wait(hold)
  for (const k of [...keys].reverse()) await robot.key(k, 'up')
  await showKey(page, label, false)
  await robot.wait(after)
  await showKey(page, label, null)
}

/** Types text for real, letter by letter, whatever the keyboard layout. */
export async function type(robot, text, ms = 55) {
  for (const ch of text) {
    await robot.char(ch)
    await robot.wait(ms)
  }
}

/** The finished clip: WebM for tips and help (1120 px), animated WebP for README and FAQ (960 px). */
export function exportClip(raw, name, { from = 0.2 } = {}) {
  const out = join(WORK, 'out')
  mkdirSync(out, { recursive: true })
  spawnSync(FFMPEG, ['-loglevel', 'error', '-y', '-ss', String(from), '-i', raw, '-vf', 'scale=1120:-2:flags=lanczos', '-c:v', 'libvpx-vp9', '-crf', '42', '-b:v', '0', '-row-mt', '1', '-an', join(out, `${name}.webm`)])
  spawnSync(FFMPEG, ['-loglevel', 'error', '-y', '-ss', String(from), '-i', raw, '-vf', 'fps=12,scale=960:-2:flags=lanczos', '-c:v', 'libwebp_anim', '-quality', '55', '-compression_level', '6', '-loop', '0', join(out, `${name}.webp`)])
  return join(out, `${name}.webm`)
}

/** Places of the demo (tz.md: the demo walk). Track points at the times of the photos. */
export const PLACES = {
  tower: { lat: 48.858264, lon: 2.29449 },
  arc: { lat: 48.86175, lon: 2.33276 },
  louvre: { lat: 48.8658573, lon: 2.3235045 },
  tuileries: { lat: 48.8652, lon: 2.3245 },
  6419: { lat: 48.865433, lon: 2.323164 },
  6423: { lat: 48.865095, lon: 2.323426 },
  6451: { lat: 48.864423, lon: 2.327107 }
}

/** Puts the photos of the walk (and, if asked, the tower) on their places in the demo copy. */
export function placeWalk(demo, { tower = false } = {}) {
  for (const n of [6419, 6423, 6451]) placePhoto(join(demo, `IMG_${n}.jpg`), PLACES[n].lat, PLACES[n].lon)
  if (tower) placePhoto(join(demo, 'IMG_6058.jpg'), PLACES.tower.lat, PLACES.tower.lon)
}
