import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import type { LatLon } from '@shared/photo'
import { scanFolder } from '../../src/main/folder'
import { shiftWall } from '@shared/clock'
import { clockPlanOf, fileMetaOf, joinPairs, type Entry } from '../../src/main/raw-jpeg'
import { runStep, savePhotos } from '../../src/main/save'
import { hasMaster, MASTER_DIR, newExifTool, tempDir } from './helpers'

const et = newExifTool()
afterAll(() => et.close())
const quiet = { info: () => {}, error: () => {} }

describe.skipIf(!hasMaster || !existsSync(join(MASTER_DIR, 'IMG_2743.JPG')))('a RAW+JPEG pair of a camera (tz.md, § 3.4)', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())
  const at = (n: string): string => join(tmp.dir, n)
  const read = async (): Promise<Entry[]> => {
    const scan = await scanFolder(tmp.dir, et)
    return joinPairs(scan.photos.map((photo, i) => ({ photo, source: scan.sources[i]!, fileMeta: fileMetaOf(photo) })))
  }
  const save = (e: Entry, coords: LatLon | null, opts = {}) =>
    savePhotos(et, [{ photo: { ...e.photo, coords, address: null, altitude: null, modified: true }, source: e.source, old: null }], quiet, undefined, opts)
  const gps = async (n: string): Promise<unknown[]> => {
    const [r] = await et.json(['-n', '-G1', '-GPS:GPSLatitude', '-XMP-exif:GPSLatitude', at(n)])
    return [r!['GPS:GPSLatitude'], r!['XMP-exif:GPSLatitude']]
  }

  it('one item; the coordinates go into both files, Ctrl+Del takes them from both; the RAW stays', async () => {
    for (const n of ['IMG_2743.CR2', 'IMG_2743.JPG']) copyFileSync(join(MASTER_DIR, n), at(n))
    const hash = (): string => createHash('sha256').update(readFileSync(at('IMG_2743.CR2'))).digest('hex')
    const before = hash()
    let [item, ...rest] = await read()
    expect(rest).toEqual([])
    expect(item!.photo.name).toBe('IMG_2743.CR2 + JPG')

    const placed = await save(item!, { lat: 49.5, lon: 36.25 })
    expect(placed.failed).toEqual([])
    expect(placed.saved[0]!.photo).toMatchObject({ coords: { lat: 49.5, lon: 36.25 }, modified: false })
    expect(await gps('IMG_2743.xmp')).toEqual([undefined, 49.5])
    expect((await gps('IMG_2743.JPG'))[0]).toBe(49.5)
    ;[item] = await read()
    expect(item!.photo.coords).toEqual({ lat: 49.5, lon: 36.25 })

    // From what saving gave back, without reading the folder again.
    const { photo, source } = placed.saved[0]!
    const removed = await save({ photo, source, fileMeta: fileMetaOf(photo) }, null)
    expect(removed.failed).toEqual([])
    expect(removed.saved[0]!.photo.coords).toBeNull()
    expect(await gps('IMG_2743.xmp')).toEqual([undefined, undefined])
    expect((await gps('IMG_2743.JPG'))[0]).toBeUndefined()
    expect(hash()).toBe(before)
  })

  it('only the JPEG has coordinates: they show, and can be removed; xmpOnly writes next to both', async () => {
    await et.run(['-overwrite_original', '-n', '-GPSLatitude=10', '-GPSLatitudeRef=N', '-GPSLongitude=20', '-GPSLongitudeRef=E', at('IMG_2743.JPG')])
    let [item] = await read()
    expect(item!.photo).toMatchObject({ coords: { lat: 10, lon: 20 }, modified: false })
    expect((await save(item!, null)).failed).toEqual([])
    ;[item] = await read()
    expect(item!.photo.coords).toBeNull()
    const jpeg = readFileSync(at('IMG_2743.JPG'))
    expect((await save(item!, { lat: 11, lon: 21 }, { xmpOnly: true })).failed).toEqual([])
    expect(readFileSync(at('IMG_2743.JPG')).equals(jpeg)).toBe(true)
    expect((await gps('IMG_2743.xmp'))[1]).toBe(11)
    expect((await gps('IMG_2743.JPG.xmp'))[1]).toBe(11)
  })
  it('the clock correction goes into both files (§ 6.10); the RAW stays; with xmpOnly — next to both', async () => {
    for (const n of ['IMG_2743.xmp', 'IMG_2743.JPG.xmp']) rmSync(at(n), { force: true })
    copyFileSync(join(MASTER_DIR, 'IMG_2743.JPG'), at('IMG_2743.JPG'))
    const hash = (n: string): string => createHash('sha256').update(readFileSync(at(n))).digest('hex')
    const time = async (n: string, tag: string): Promise<string> =>
      String((await et.json([`-${tag}`, at(n)]))[0]?.['DateTimeOriginal']).replace(/^(\d+):(\d+):/, '$1-$2-').slice(0, 19)
    const correct = async (seconds: number, xmpOnly: boolean): Promise<string> => {
      const [item] = await read()
      const wall = shiftWall(item!.photo.date!, seconds)
      const plan = clockPlanOf({ ...item!, photo: { ...item!.photo, date: wall } }, seconds, xmpOnly)
      if (!('steps' in plan)) throw new Error('skipped')
      for (const step of plan.steps) await runStep(et, step)
      const again = await read()
      expect(again).toHaveLength(1)
      expect(again[0]!.photo.date).toBe(wall)
      return wall
    }
    const raw = hash('IMG_2743.CR2')
    const wall = await correct(3780, false)
    expect(await time('IMG_2743.xmp', 'XMP:DateTimeOriginal')).toBe(wall)
    expect(await time('IMG_2743.JPG', 'EXIF:DateTimeOriginal')).toBe(wall)

    const jpeg = hash('IMG_2743.JPG')
    const wall2 = await correct(-60, true)
    expect(await time('IMG_2743.xmp', 'XMP:DateTimeOriginal')).toBe(wall2)
    expect(await time('IMG_2743.JPG.xmp', 'XMP:DateTimeOriginal')).toBe(wall2)
    expect([hash('IMG_2743.CR2'), hash('IMG_2743.JPG')]).toEqual([raw, jpeg])
  })
})
