import { copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { shiftWall } from '../../src/shared/clock'
import { clockWritePlan } from '../../src/shared/clock-write'
import { scanFolder } from '../../src/main/folder'
import { runStep } from '../../src/main/save'
import { hasMaster, hasVideos, makeJpeg, MASTER_DIR, newExifTool, tempDir, VIDEO_DIR } from './helpers'

const et = newExifTool()
afterAll(() => et.close())

/** Writes the correction of one photo by its plan and reads the folder again. */
async function correct(dir: string, name: string, seconds: number, xmpOnly = false): Promise<{ before: string; after: string | null }> {
  const first = await scanFolder(dir, et)
  const i = first.photos.findIndex((p) => p.name === name)
  const before = first.photos[i]!.date!
  const plan = clockWritePlan(first.sources[i]!, shiftWall(before, seconds), seconds, {
    xmpOnly,
    live: first.sources[i]!.live?.kind === 'pair' ? first.sources[i]!.live.video : null
  })
  if (!('steps' in plan)) throw new Error('skipped')
  for (const step of plan.steps) await runStep(et, step)
  const again = await scanFolder(dir, et)
  return { before, after: again.photos.find((p) => p.name === name)?.date ?? null }
}

describe('the clock corrections written into the files (tz.md, § 6.10)', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  it('a JPEG: its time is the corrected one when read again', async () => {
    await makeJpeg(join(tmp.dir, 'a.jpg'))
    await et.run(['-overwrite_original', '-EXIF:DateTimeOriginal=2010:10:11 15:35:36', join(tmp.dir, 'a.jpg')])
    const { after } = await correct(tmp.dir, 'a.jpg', 3780)
    expect(after).toBe('2010-10-11 16:38:36')
  })

  it('with xmpOnly the file stays, the sidecar of its whole name has the time and is read first', async () => {
    await makeJpeg(join(tmp.dir, 'b.jpg'))
    await et.run(['-overwrite_original', '-EXIF:DateTimeOriginal=2010:10:11 15:35:36', join(tmp.dir, 'b.jpg')])
    const { after } = await correct(tmp.dir, 'b.jpg', -3600, true)
    expect(after).toBe('2010-10-11 14:35:36')
    expect(existsSync(join(tmp.dir, 'b.jpg.xmp'))).toBe(true)
    const [inFile] = await et.json(['-EXIF:DateTimeOriginal', join(tmp.dir, 'b.jpg')])
    expect(String(inFile?.['DateTimeOriginal'])).toBe('2010:10:11 15:35:36')
  })
})

describe.skipIf(!hasMaster)('a RAW file: only its sidecar (tz.md, § 6.10)', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  it('the sidecar is created with the corrected time, which overrides the time inside the RAW', async () => {
    copyFileSync(join(MASTER_DIR, 'cr2-no-xmp.CR2'), join(tmp.dir, 'cr2-no-xmp.CR2'))
    const { before, after } = await correct(tmp.dir, 'cr2-no-xmp.CR2', 3600)
    expect(after).toBe(shiftWall(before, 3600))
    expect(existsSync(join(tmp.dir, 'cr2-no-xmp.xmp'))).toBe(true)
    // With the fraction of the second from the RAW (a burst); a second correction keeps it.
    const time = async (): Promise<string> => String((await et.json(['-XMP:DateTimeOriginal', join(tmp.dir, 'cr2-no-xmp.xmp')]))[0]?.['DateTimeOriginal'])
    expect(await time()).toMatch(/:41\.63$/)
    await correct(tmp.dir, 'cr2-no-xmp.CR2', -60)
    expect(await time()).toMatch(/:41\.63$/)
  })
})

/** The hash of the picture or the film itself, without the metadata. */
async function dataHash(path: string): Promise<string> {
  const [rec] = await et.json(['-api', 'requesttags=imagedatahash', '-ImageDataHash', path])
  return String(rec?.['ImageDataHash'] ?? '')
}

describe.skipIf(!hasMaster)('real files of other formats: the time moves, the picture does not change (tz.md, § 6.10)', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  it.each([['dng.dng', []], ['HEIC-xmp-coord.HEIC', []], ['IMG_9119.HEIC', ['IMG_9119.MOV']]] as [string, string[]][])('%s', async (name, pair) => {
    const files = [name, ...pair]
    for (const f of files) copyFileSync(join(MASTER_DIR, f), join(tmp.dir, f))
    const created = async (): Promise<string[]> =>
      Promise.all(pair.map(async (f) => String((await et.json(['-QuickTime:CreateDate', join(tmp.dir, f)]))[0]?.['CreateDate']).replace(/^(\d+):(\d+):/, '$1-$2-')))
    const hashes = await Promise.all(files.map((f) => dataHash(join(tmp.dir, f))))
    const films = await created()
    const { before, after } = await correct(tmp.dir, name, 3780)
    expect(after).toBe(shiftWall(before, 3780))
    expect(await created()).toEqual(films.map((d) => shiftWall(d, 3780)))
    expect(hashes.every((h) => h.length === 32)).toBe(true)
    expect(await Promise.all(files.map((f) => dataHash(join(tmp.dir, f))))).toEqual(hashes)
  })
})

describe.skipIf(!hasVideos)('real videos: the time moves, the film does not change (tz.md, § 6.10)', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  it.each(['MVI_3573.MOV', 'karma.mp4'])('%s', async (name) => {
    copyFileSync(join(VIDEO_DIR, name), join(tmp.dir, name))
    const hash = await dataHash(join(tmp.dir, name))
    const { before, after } = await correct(tmp.dir, name, -3780)
    expect(after).toBe(shiftWall(before, -3780))
    expect(hash).toHaveLength(32)
    expect(await dataHash(join(tmp.dir, name))).toBe(hash)
  })
})
