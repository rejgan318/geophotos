import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import { afterAll, describe, expect, it } from 'vitest'
import { removeMotionVideo, runOnFile } from '../../src/main/utilities'
import { REMOVE_ALL_ARGS, SHOW_ALL_ARGS } from '../../src/shared/utilities'
import { MASTER_DIR, hasMaster, makeJpeg, newExifTool, tempDir } from './helpers'

// sharp keeps files it read open on Windows: the temporary folder could not go.
sharp.cache(false)

const exiftool = newExifTool()
const tmp = tempDir()

afterAll(() => {
  exiftool.close()
  tmp.remove()
})

/** A fake MP4: an `ftyp` box and some bytes. */
function fakeMp4(n = 4000): Buffer {
  const box = Buffer.from([0, 0, 0, 24, ...Buffer.from('ftypmp42'), 0, 0, 0, 0, ...Buffer.from('mp42isom')])
  return Buffer.concat([box, Buffer.alloc(n, 7)])
}

async function smallJpeg(color: string): Promise<Buffer> {
  return sharp({ create: { width: 32, height: 24, channels: 3, background: color } }).jpeg().toBuffer()
}

/**
 * A Google Motion Photo made by hand: the main JPEG with the Container directory in its XMP, then
 * (if `gainMap`) a second JPEG, then the video.
 */
async function motionPhoto(path: string, gainMap: boolean): Promise<{ video: Buffer; map: Buffer | null }> {
  await makeJpeg(path)
  const video = fakeMp4()
  const map = gainMap ? await smallJpeg('#808080') : null
  const items = [
    '{Item={Mime=image/jpeg,Semantic=Primary,Length=0,Padding=0}}',
    ...(map ? [`{Item={Mime=image/jpeg,Semantic=GainMap,Length=${map.length}}}`] : []),
    `{Item={Mime=video/mp4,Semantic=MotionPhoto,Length=${video.length},Padding=0}}`
  ]
  await exiftool.run(['-overwrite_original', '-XMP-GCamera:MotionPhoto=1', '-XMP-GCamera:MotionPhotoVersion=1', `-XMP-GContainer:ContainerDirectory=[${items.join(',')}]`, path])
  writeFileSync(path, Buffer.concat([readFileSync(path), ...(map ? [map] : []), video]))
  return { video, map }
}

describe('Remove Motion Photo Video', () => {
  it('cuts only the video: the gain map stays, the marks go', async () => {
    const f = join(tmp.dir, 'motion-hdr.jpg')
    const { video, map } = await motionPhoto(f, true)
    const size = statSync(f).size
    const r = await removeMotionVideo(exiftool, f)
    expect(r.outcome, r.message ?? '').toBe('changed')
    expect(statSync(f).size).toBeLessThan(size - video.length + 200)
    const rec = (await exiftool.json(['-n', '-struct', '-ContainerDirectory', '-XMP-GCamera:all', f]))[0]!
    expect(rec['MotionPhoto']).toBeUndefined()
    expect(rec['ContainerDirectory']).toHaveLength(2)
    expect((await exiftool.binary(f, 'GainMapImage'))?.equals(map!)).toBe(true)
    expect(await exiftool.binary(f, 'MotionPhotoVideo')).toBeNull()
    expect(readdirSync(tmp.dir).filter((n) => n.includes('geophotos-tmp'))).toEqual([])
  })

  it('without a gain map the directory goes', async () => {
    const f = join(tmp.dir, 'motion.jpg')
    await motionPhoto(f, false)
    const r = await removeMotionVideo(exiftool, f)
    expect(r.outcome, r.message ?? '').toBe('changed')
    const rec = (await exiftool.json(['-n', '-struct', '-ContainerDirectory', '-XMP-GCamera:all', f]))[0]!
    expect(rec['ContainerDirectory']).toBeUndefined()
    expect(rec['MotionPhoto']).toBeUndefined()
  })

  it('a wrong length in the XMP: the file is not touched', async () => {
    const f = join(tmp.dir, 'motion-bad.jpg')
    const { video } = await motionPhoto(f, true)
    // The video claims to be longer than it is: its start is not an MP4.
    await exiftool.run(['-overwrite_original', `-XMP-GContainer:ContainerDirectory=[{Item={Mime=image/jpeg,Semantic=Primary}},{Item={Mime=video/mp4,Semantic=MotionPhoto,Length=${video.length + 10}}}]`, f])
    const bytes = readFileSync(f)
    const r = await removeMotionVideo(exiftool, f)
    expect(r.outcome).toBe('error')
    expect(readFileSync(f).equals(bytes)).toBe(true)
    expect(readdirSync(tmp.dir).filter((n) => n.includes('geophotos-tmp'))).toEqual([])
  })

  it('a photo without a video is skipped', async () => {
    const f = join(tmp.dir, 'plain.jpg')
    await makeJpeg(f)
    const bytes = readFileSync(f)
    expect((await removeMotionVideo(exiftool, f)).outcome).toBe('skipped')
    expect(readFileSync(f).equals(bytes)).toBe(true)
  })

  const xiaomi = hasMaster ? readdirSync(MASTER_DIR).find((n) => /^MVIMG_.*\.jpg$/i.test(n)) : undefined
  it.skipIf(!xiaomi)('a real Motion Photo with HDR (copy)', async () => {
    const f = join(tmp.dir, xiaomi!)
    await copyFile(join(MASTER_DIR, xiaomi!), f)
    const mapBefore = await exiftool.binary(f, 'MPImage2')
    const r = await removeMotionVideo(exiftool, f)
    expect(r.outcome, r.message ?? '').toBe('changed')
    const rec = (await exiftool.json(['-n', '-struct', '-a', '-ContainerDirectory', '-XMP-GCamera:all', '-Warning', f]))[0]!
    expect(rec['MotionPhoto']).toBeUndefined()
    expect(rec['Warning']).toBeUndefined()
    expect((await exiftool.binary(f, 'MPImage2'))?.equals(mapBefore!)).toBe(true)
    await sharp(f).stats()
  })
})

describe('Remove All Metadata Except Location', () => {
  it('keeps the place, the date and the orientation; the rest goes', async () => {
    const f = join(tmp.dir, 'all.jpg')
    await makeJpeg(f)
    await exiftool.run([
      '-overwrite_original',
      '-EXIF:GPSLatitude=10.5',
      '-EXIF:GPSLatitudeRef=S',
      '-EXIF:GPSLongitude=20.25',
      '-EXIF:GPSLongitudeRef=E',
      '-EXIF:GPSImgDirection=90',
      '-EXIF:DateTimeOriginal=2026:01:02 03:04:05',
      '-EXIF:Orientation#=6',
      '-EXIF:Make=TestMake',
      '-EXIF:Model=TestModel',
      '-XMP-dc:Subject=keyword',
      '-XMP-photoshop:City=Town',
      '-IPTC:Keywords=keyword',
      f
    ])
    const r = await runOnFile(exiftool, REMOVE_ALL_ARGS, f, false)
    expect(r.outcome, r.message ?? '').toBe('changed')
    const rec = (await exiftool.json(['-n', '-G1', f]))[0]!
    expect(rec['GPS:GPSLatitude']).toBe(10.5)
    expect(rec['GPS:GPSLatitudeRef']).toBe('S')
    expect(rec['GPS:GPSImgDirection']).toBe(90)
    expect(rec['ExifIFD:DateTimeOriginal']).toBe('2026:01:02 03:04:05')
    expect(rec['IFD0:Orientation']).toBe(6)
    expect(rec['XMP-photoshop:City']).toBe('Town')
    expect(rec['IFD0:Make']).toBeUndefined()
    expect(rec['IFD0:Model']).toBeUndefined()
    expect(rec['XMP-dc:Subject']).toBeUndefined()
    expect(rec['IPTC:Keywords']).toBeUndefined()
    expect(existsSync(`${f}_original`)).toBe(false)
  })

  it('a Motion Photo stays one, with its gain map', async () => {
    const f = join(tmp.dir, 'all-motion.jpg')
    const { video } = await motionPhoto(f, true)
    const r = await runOnFile(exiftool, REMOVE_ALL_ARGS, f, false)
    expect(r.outcome, r.message ?? '').toBe('changed')
    expect((await exiftool.binary(f, 'MotionPhotoVideo'))?.equals(video)).toBe(true)
  })
})

describe('Show All Metadata', () => {
  it('prints the tags by group with their names, changes nothing', async () => {
    const f = join(tmp.dir, 'show.jpg')
    await makeJpeg(f)
    await exiftool.run(['-overwrite_original', '-EXIF:Make=TestMake', f])
    const bytes = readFileSync(f)
    const r = await runOnFile(exiftool, SHOW_ALL_ARGS, f, true)
    expect(r.outcome).toBe('read')
    expect(r.output).toMatch(/---- IFD0 ----/)
    expect(r.output).toMatch(/^Make\s+: TestMake/m)
    expect(readFileSync(f).equals(bytes)).toBe(true)
  })

  it('an unreadable file is an error', async () => {
    const r = await runOnFile(exiftool, SHOW_ALL_ARGS, join(tmp.dir, 'missing.jpg'), true)
    expect(r.outcome).toBe('error')
  })
})

