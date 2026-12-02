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
  rmSync(demo, { recursive: true, force: true })
  rmSync(profile, { recursive: true, force: true })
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
    key: (k, state) => cmd(`key ${k} ${state}`),
    wheel: (n) => cmd(`wheel ${n}`),
    front: () => cmd('front'),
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
