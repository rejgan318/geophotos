import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { assignAddress, assignCoords } from '@shared/edits'
import type { FileMeta, Photo } from '@shared/photo'
import { scanFolder } from '../../src/main/folder'
import { savePhotos, type SaveLog, type SaveOutcome } from '../../src/main/save'
import { copyMaster, hasMaster, hasVideos, makeJpeg, newExifTool, tempDir, VIDEO_DIR, writeTags } from './helpers'

const et = newExifTool()
const tmp = tempDir()
afterAll(() => {
  et.close()
  tmp.remove()
})

const log: SaveLog = { info: () => {}, error: () => {} }
const sha = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex')
const meta = (p: Photo): FileMeta => ({ coords: p.coords, address: p.address, altitude: p.altitude })

let n = 0
async function jpeg(tags: string[] = []): Promise<{ dir: string; file: string }> {
  const dir = join(tmp.dir, `f${++n}`)
  mkdirSync(dir)
  const file = join(dir, 'IMG_0001.JPG')
  await makeJpeg(file)
  if (tags.length) await writeTags(et, file, ['-n', ...tags])
  return { dir, file }
}

/** Reads the folder, applies a change to its only photo, saves it as the program does. */
async function save(
  dir: string,
  edit: (photos: Photo[], file: FileMeta[]) => Photo[],
  opts: { agent?: string; xmpOnly?: boolean } = { agent: 'GeoPhotos 0.54.0' }
): Promise<SaveOutcome> {
  const folder = await scanFolder(dir, et)
  const photos = [...folder.photos]
  const file = photos.map(meta)
  for (const p of edit(photos, file)) photos[p.id] = p
  const items = photos.filter((p) => p.modified).map((p) => ({ photo: p, source: folder.sources[p.id]!, old: file[p.id]?.coords ?? null }))
  const out = await savePhotos(et, items, log, undefined, opts)
  expect(out.failed).toEqual([])
  return out
}

const place = (lat: number, lon: number) => (photos: Photo[], f: FileMeta[]) => assignCoords(photos, f, [0], { lat, lon })

async function tags(file: string): Promise<Record<string, unknown>> {
  const [rec] = await et.json(['-n', '-struct', '-XMP-xmpMM:History', '-XMP-xmp:CreatorTool', '-EXIF:Software', file])
  return rec ?? {}
}

const LR = {
  Action: 'derived',
  Parameters: 'converted from image/x-canon-cr2 to image/jpeg, saved to new location',
  SoftwareAgent: 'Adobe Photoshop Lightroom Classic 13.0 (Windows)',
  When: '2026:11:01 12:00:00+02:00'
}

describe('the GeoPhotos mark in the XMP edit history (tz.md, § 6.11)', () => {
  it('a JPEG without XMP gets one: "saved /metadata" by GeoPhotos with the local time; no creator tool', async () => {
    const { dir, file } = await jpeg(['-EXIF:Software=Camera 1.0'])
    const before = Date.now()
    await save(dir, place(48.85, 2.29))
    const t = await tags(file)
    const h = t.History as Record<string, unknown>[]
    expect(h).toHaveLength(1)
    expect(h[0]).toMatchObject({ Action: 'saved', Changed: '/metadata', SoftwareAgent: 'GeoPhotos 0.54.0' })
    const when = String(h[0]!.When)
    expect(when).toMatch(/^\d{4}:\d\d:\d\d \d\d:\d\d:\d\d[+-]\d\d:\d\d$/)
    const iso = when.replace(/^(\d{4}):(\d\d):(\d\d) /, '$1-$2-$3T')
    expect(Math.abs(Date.parse(iso) - before)).toBeLessThan(60_000)
    expect(t.CreatorTool).toBeUndefined()
    expect(t.Software).toBe('Camera 1.0')
  })

  it('saved again: the last GeoPhotos event is updated, not repeated; deleting is marked too', async () => {
    const { dir, file } = await jpeg()
    await save(dir, place(1, 2))
    await save(dir, (photos, f) => assignAddress(photos, f, [0], { city: 'A', state: '', country: 'B', countryCode: 'BB', location: '' }), { agent: 'GeoPhotos 0.54.1' })
    let h = (await tags(file)).History as Record<string, unknown>[]
    expect(h).toHaveLength(1)
    expect(h[0]!.SoftwareAgent).toBe('GeoPhotos 0.54.1')
    await save(dir, (photos, f) => assignCoords(photos, f, [0], null), { agent: 'GeoPhotos 0.54.2' })
    h = (await tags(file)).History as Record<string, unknown>[]
    expect(h).toHaveLength(1)
    expect(h[0]!.SoftwareAgent).toBe('GeoPhotos 0.54.2')
  })

  it('another program\'s history is kept: the mark goes after it, and only the mark is updated', async () => {
    const { dir, file } = await jpeg()
    const lr = `{Action=derived,Parameters=${LR.Parameters.replace(/,/g, '|,')},SoftwareAgent=${LR.SoftwareAgent},When=${LR.When}}`
    await writeTags(et, file, [`-XMP-xmpMM:History+=${lr}`])
    await save(dir, place(1, 2))
    await save(dir, place(3, 4), { agent: 'GeoPhotos 0.55.0' })
    const h = (await tags(file)).History as Record<string, unknown>[]
    expect(h).toHaveLength(2)
    expect(h[0]).toEqual(LR)
    expect(h[1]!.SoftwareAgent).toBe('GeoPhotos 0.55.0')
  })

  it('a sidecar the program creates (save.xmpOnly) gets the mark and the creator tool; the file is not changed', async () => {
    const { dir, file } = await jpeg()
    const hash = sha(file)
    await save(dir, place(1, 2), { agent: 'GeoPhotos 0.54.0', xmpOnly: true })
    expect(sha(file)).toBe(hash)
    const t = await tags(`${file}.xmp`)
    expect(t.CreatorTool).toBe('GeoPhotos 0.54.0')
    expect((t.History as Record<string, unknown>[])[0]!.SoftwareAgent).toBe('GeoPhotos 0.54.0')
    // Written again: the creator tool stays as it was.
    await save(dir, place(3, 4), { agent: 'GeoPhotos 0.55.0', xmpOnly: true })
    expect((await tags(`${file}.xmp`)).CreatorTool).toBe('GeoPhotos 0.54.0')
  })

  it('an existing sidecar written with the file gets the mark too, without the creator tool', async () => {
    const { dir, file } = await jpeg()
    await writeTags(et, `${file}.xmp`, ['-XMP-dc:Title=x'])
    await save(dir, place(1, 2))
    const t = await tags(`${file}.xmp`)
    expect((t.History as Record<string, unknown>[])[0]!.SoftwareAgent).toBe('GeoPhotos 0.54.0')
    expect(t.CreatorTool).toBeUndefined()
    expect(((await tags(file)).History as unknown[]).length).toBe(1)
  })

  it('without an agent (the utilities) there is no mark', async () => {
    const { dir, file } = await jpeg()
    await save(dir, place(1, 2), {})
    expect((await tags(file)).History).toBeUndefined()
  })
})

/** Places every photo of the folder and saves; the files written, from the log (tz.md, § 6.9). */
async function placeAll(dir: string): Promise<{ written: string[]; raw: Record<string, string> }> {
  const folder = await scanFolder(dir, et)
  const photos = [...folder.photos]
  const file = photos.map(meta)
  for (const p of assignCoords(photos, file, photos.map((p) => p.id), { lat: 10.5, lon: 20.5 })) photos[p.id] = p
  const lines: string[] = []
  const items = photos.filter((p) => p.modified).map((p) => ({ photo: p, source: folder.sources[p.id]!, old: file[p.id]?.coords ?? null }))
  const raw = Object.fromEntries(readdirSync(dir).filter((f) => /\.(cr2|avi|mpg)$/i.test(f)).map((f) => [f, sha(join(dir, f))]))
  const out = await savePhotos(et, items, { info: (m) => lines.push(m), error: (m) => lines.push(m) }, undefined, { agent: 'GeoPhotos 0.54.0' })
  expect(out.failed).toEqual([])
  const written = lines.flatMap((l) => (l.split('; to: ')[1] ?? '').split(', ').map((s) => s.replace(/ \(created\)$/, '')))
  return { written, raw }
}

async function expectMarked(written: string[]): Promise<void> {
  expect(written.length).toBeGreaterThan(0)
  for (const path of written) {
    const h = (await tags(path)).History
    const list = (Array.isArray(h) ? h : [h]) as Record<string, unknown>[]
    expect(list.at(-1)?.SoftwareAgent, path).toBe('GeoPhotos 0.54.0')
  }
}

describe.skipIf(!hasMaster)('the mark in the test photos of every format (master set)', () => {
  it('every file and sidecar written is marked; RAW files are not changed', async () => {
    const dir = join(tmp.dir, 'master')
    mkdirSync(dir)
    await copyMaster(dir)
    const { written, raw } = await placeAll(dir)
    await expectMarked(written)
    for (const [f, h] of Object.entries(raw)) expect(sha(join(dir, f)), f).toBe(h)
  })
})

describe.skipIf(!hasVideos)('the mark in videos (video set)', () => {
  it('MP4 and MOV get it in their XMP; a video only a sidecar is written for stays as it was', async () => {
    const dir = join(tmp.dir, 'videos')
    mkdirSync(dir)
    for (const f of readdirSync(VIDEO_DIR).filter((f) => /\.(mp4|mov|mpg)$/i.test(f)).slice(0, 4)) copyFileSync(join(VIDEO_DIR, f), join(dir, f))
    const { written, raw } = await placeAll(dir)
    await expectMarked(written)
    for (const [f, h] of Object.entries(raw)) expect(sha(join(dir, f)), f).toBe(h)
  })
})
