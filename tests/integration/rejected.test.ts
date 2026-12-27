import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { scanFiles, scanFolder } from '../../src/main/folder'
import { hasMaster, makeJpeg, MASTER_DIR, newExifTool, tempDir, writeTags } from './helpers'

const et = newExifTool()
afterAll(() => et.close())

const names = (s: { photos: { name: string }[] }): string[] => s.photos.map((p) => p.name).sort()

describe('photos rejected in Lightroom (tz.md, § 3.2.1)', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  beforeAll(async () => {
    const at = (n: string): string => join(tmp.dir, n)
    mkdirSync(at('sub'))
    for (const n of ['plain.jpg', 'none.jpg', 'picked.jpg', 'rejected.jpg', 'sidecar.jpg', 'sub/deep.jpg']) await makeJpeg(at(n))
    await writeTags(et, at('none.jpg'), ['-XMP-xmpDM:Pick=0'])
    await writeTags(et, at('picked.jpg'), ['-XMP-xmpDM:Pick=1'])
    await writeTags(et, at('rejected.jpg'), ['-XMP-xmpDM:Pick=-1', '-XMP-xmpDM:Good=false'])
    await writeTags(et, at('sidecar.jpg.xmp'), ['-XMP-xmpDM:Pick=-1'])
    await writeTags(et, at('sub/deep.jpg'), ['-XMP-xmpDM:Pick=-1'])
  })

  it('a folder opened whole comes without them, its subfolders too', async () => {
    const top = await scanFolder(tmp.dir, et, { skipRejected: true })
    expect(names(top)).toEqual(['none.jpg', 'picked.jpg', 'plain.jpg'])
    expect(top.rejected).toBe(2)
    const all = await scanFolder(tmp.dir, et, { subfolders: true, skipRejected: true })
    expect(names(all)).toEqual(['none.jpg', 'picked.jpg', 'plain.jpg'])
    expect(all.rejected).toBe(3)
  })

  it('without the option (batch mode) and chosen as files they are there', async () => {
    expect(names(await scanFolder(tmp.dir, et))).toHaveLength(5)
    const files = await scanFiles(tmp.dir, [join(tmp.dir, 'rejected.jpg'), join(tmp.dir, 'sidecar.jpg')], et)
    expect(names(files)).toEqual(['rejected.jpg', 'sidecar.jpg'])
  })
})

describe.skipIf(!hasMaster)('a rejected RAW+JPEG pair (tz.md, § 3.2.1)', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  it('the flag in the sidecar is for both files; a flag in the JPEG — only for it', async () => {
    const raw = join(MASTER_DIR, 'cr2-no-xmp.CR2')
    for (const n of ['a', 'b', 'c']) {
      copyFileSync(raw, join(tmp.dir, `${n}.CR2`))
      await makeJpeg(join(tmp.dir, `${n}.jpg`))
    }
    await writeTags(et, join(tmp.dir, 'a.xmp'), ['-XMP-xmpDM:Pick=-1'])
    await writeTags(et, join(tmp.dir, 'b.xmp'), ['-XMP-xmpDM:Pick=0'])
    await writeTags(et, join(tmp.dir, 'c.jpg'), ['-XMP-xmpDM:Pick=-1'])
    expect(names(await scanFolder(tmp.dir, et, { skipRejected: true }))).toEqual(['b.CR2', 'b.jpg', 'c.CR2'])
  })

  it('a Live Photo goes with its MOV', async () => {
    const live = tempDir()
    try {
      for (const n of ['IMG_9119.HEIC', 'IMG_9119.MOV']) copyFileSync(join(MASTER_DIR, n), join(live.dir, n))
      await writeTags(et, join(live.dir, 'IMG_9119.HEIC'), ['-XMP-xmpDM:Pick=-1'])
      expect(names(await scanFolder(live.dir, et, { skipRejected: true }))).toEqual([])
    } finally {
      live.remove()
    }
  })
})
