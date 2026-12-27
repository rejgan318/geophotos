import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { scanFolder, type ScannedFolder } from '../../src/main/folder'
import { LARGE_SIZE, makeFull, makeImage, makeThumbnail, THUMB_SIZE } from '../../src/main/thumbnails'
import { copyMaster, hasMaster, jxlFile, newExifTool, tempDir } from './helpers'

const et = newExifTool()
afterAll(() => et.close())

async function expectThumb(buf: Buffer): Promise<void> {
  const m = await sharp(buf).metadata()
  expect(m.format).toBe('jpeg')
  expect(Math.max(m.width ?? 0, m.height ?? 0)).toBeLessThanOrEqual(THUMB_SIZE)
  expect(Math.max(m.width ?? 0, m.height ?? 0)).toBeGreaterThan(THUMB_SIZE / 2)
}

describe.skipIf(!hasMaster)('thumbnails of every test photo (tz.md, § 3.3.4)', () => {
  const tmp = tempDir()
  let folder: ScannedFolder

  beforeAll(async () => {
    await copyMaster(tmp.dir)
    folder = await scanFolder(tmp.dir, et)
  })
  afterAll(() => tmp.remove())

  it('each photo gets a JPEG thumbnail', async () => {
    for (const [i, photo] of folder.photos.entries()) {
      const source = folder.sources[i]!
      // Videos get the thumbnail of Windows, which needs Electron (tz.md, § 3.3.6).
      if (source.preview === 'system') continue
      await expectThumb(await makeThumbnail(source, et)).catch((e: unknown) => {
        throw new Error(`${photo.name}: ${String(e)}`)
      })
    }
  })

  it('the photo view gets a large image of every photo, up to LARGE_SIZE (tz.md, § 4.14.1)', async () => {
    for (const [i, photo] of folder.photos.entries()) {
      if (folder.sources[i]!.preview === 'system') continue
      const m = await sharp(await makeImage(folder.sources[i]!, et, LARGE_SIZE)).metadata()
      const side = Math.max(m.width ?? 0, m.height ?? 0)
      expect(m.format, photo.name).toBe('jpeg')
      expect(side, photo.name).toBeLessThanOrEqual(LARGE_SIZE)
      expect(side, photo.name).toBeGreaterThan(THUMB_SIZE)
    }
  })

  it('RAW and HEIC use the embedded preview', () => {
    const src = (n: string) => folder.sources[folder.photos.findIndex((p) => p.name === n)]!
    expect(src('cr2-no-xmp.CR2').previewTag).toBe('PreviewImage')
    expect(src('dng.dng').previewTag).toBe('PreviewImage')
    expect(src('HEIC-xmp-coord.HEIC').previewTag).toBe('PreviewImage')
  })
})

describe('thumbnail failures', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  it('a broken file cannot be shown (→ placeholder, § 3.3.5)', async () => {
    const file = join(tmp.dir, 'broken.jpg')
    writeFileSync(file, Buffer.from('this is not a jpeg at all'))
    const { sources } = await scanFolder(tmp.dir, et)
    await expect(makeThumbnail(sources[0]!, et)).rejects.toThrow()
  })
})

describe('JPEG XL (tz.md, § 3.3.4)', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  it('images come from the decoder of the program, the full one is the file itself', async () => {
    const file = join(tmp.dir, 'a.jxl')
    writeFileSync(file, jxlFile())
    const { sources } = await scanFolder(tmp.dir, et)
    const asked: [string, number][] = []
    const decoder = (path: string, size: number): Promise<Buffer> => {
      asked.push([path, size])
      return Promise.resolve(Buffer.from('jpeg'))
    }
    expect((await makeThumbnail(sources[0]!, et, undefined, decoder)).toString()).toBe('jpeg')
    await makeImage(sources[0]!, et, LARGE_SIZE, undefined, decoder)
    expect(asked).toEqual([[file, THUMB_SIZE], [file, LARGE_SIZE]])
    expect(await makeFull(sources[0]!, et)).toEqual({ data: jxlFile(), type: 'image/jxl' })
    await expect(makeThumbnail(sources[0]!, et)).rejects.toThrow()
  })
})

describe('the full image for zooming in the photo view (tz.md, § 4.14.1)', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  it('a JPEG larger than the view image — the file itself; a smaller one — none', async () => {
    const big = join(tmp.dir, 'big.jpg')
    const small = join(tmp.dir, 'small.jpg')
    await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#468' } }).jpeg().toFile(big)
    await sharp({ create: { width: 2000, height: 1500, channels: 3, background: '#468' } }).jpeg().toFile(small)
    const { photos, sources } = await scanFolder(tmp.dir, et)
    const src = (n: string) => sources[photos.findIndex((p) => p.name === n)]!
    const full = await makeFull(src('big.jpg'), et)
    expect(full?.type).toBe('image/jpeg')
    expect(full?.data.equals(readFileSync(big))).toBe(true)
    expect(await makeFull(src('small.jpg'), et)).toBeNull()
  })
})

describe.skipIf(!hasMaster)('full images of the test photos (tz.md, § 4.14.1)', () => {
  const tmp = tempDir()
  let folder: ScannedFolder

  beforeAll(async () => {
    await copyMaster(tmp.dir)
    folder = await scanFolder(tmp.dir, et)
  })
  afterAll(() => tmp.remove())

  it('every photo: an image larger than the view image, or none; videos — none', async () => {
    for (const [i, photo] of folder.photos.entries()) {
      const source = folder.sources[i]!
      const full = await makeFull(source, et).catch((e: unknown) => {
        throw new Error(`${photo.name}: ${String(e)}`)
      })
      if (source.preview === 'system') expect(full, photo.name).toBeNull()
      if (!full) continue
      const m = await sharp(full.data).metadata()
      expect(Math.max(m.width ?? 0, m.height ?? 0), photo.name).toBeGreaterThan(THUMB_SIZE)
    }
  })
})
