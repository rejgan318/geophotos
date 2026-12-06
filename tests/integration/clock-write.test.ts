import { copyFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { shiftWall } from '../../src/shared/clock'
import { clockWritePlan } from '../../src/shared/clock-write'
import { scanFolder } from '../../src/main/folder'
import { runStep } from '../../src/main/save'
import { hasMaster, makeJpeg, MASTER_DIR, newExifTool, tempDir } from './helpers'

const et = newExifTool()
afterAll(() => et.close())

/** Writes the correction of one photo by its plan and reads the folder again. */
async function correct(dir: string, name: string, seconds: number, xmpOnly = false): Promise<{ before: string; after: string | null }> {
  const first = await scanFolder(dir, et)
  const i = first.photos.findIndex((p) => p.name === name)
  const before = first.photos[i]!.date!
  const plan = clockWritePlan(first.sources[i]!, shiftWall(before, seconds), seconds, { xmpOnly })
  if (!('steps' in plan)) throw new Error('skipped')
  for (const step of plan.steps) await runStep(et, step)
  const again = await scanFolder(dir, et)
  return { before, after: again.photos.find((p) => p.name === name)?.date ?? null }
}

describe('the clock corrections written into the files (tz.md, § 9.3)', () => {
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

describe.skipIf(!hasMaster)('a RAW file: only its sidecar (tz.md, § 9.3)', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  it('the sidecar is created with the corrected time, which overrides the time inside the RAW', async () => {
    copyFileSync(join(MASTER_DIR, 'cr2-no-xmp.CR2'), join(tmp.dir, 'cr2-no-xmp.CR2'))
    const { before, after } = await correct(tmp.dir, 'cr2-no-xmp.CR2', 3600)
    expect(after).toBe(shiftWall(before, 3600))
    expect(existsSync(join(tmp.dir, 'cr2-no-xmp.xmp'))).toBe(true)
  })
})
