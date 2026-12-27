import { createHash } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { assignAddress, assignAltitude, assignCoords } from '@shared/edits'
import type { LatLon, Photo } from '@shared/photo'
import { scanFolder, type ScannedFolder } from '../../src/main/folder'
import { savePhotos, type SaveLog, type SaveOutcome } from '../../src/main/save'
import { samsungTrailer } from '../unit/samsung-trailer'
import { copyMaster, hasMaster, JXL_CODESTREAM, jxlFile, makeJpeg, newExifTool, tempDir, writeTags } from './helpers'

const et = newExifTool()
afterAll(() => et.close())

function memoryLog(): SaveLog & { lines: string[] } {
  const lines: string[] = []
  return { lines, info: (m) => lines.push(`info ${m}`), error: (m) => lines.push(`error ${m}`) }
}

const sha = (file: string): string => createHash('sha256').update(readFileSync(file)).digest('hex')

/** XMP tags other than GPS and the toolkit name: what must survive an update (tz.md, § 6.4). */
async function otherXmpTags(file: string): Promise<Record<string, unknown>> {
  const [rec] = await et.json(['-n', '-G1', '-a', '-XMP:all', file])
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(rec ?? {})) {
    if (k === 'SourceFile' || /GPS/.test(k) || /XMPToolkit/.test(k)) continue
    out[k] = v
  }
  return out
}

/** Gives the named photos coordinates (as the window does) and saves them. */
async function assignAndSave(
  folder: ScannedFolder,
  targets: Record<string, LatLon>,
  log: SaveLog
): Promise<SaveOutcome> {
  const photos = [...folder.photos]
  const file = photos.map((p) => ({ coords: p.coords, address: p.address, altitude: p.altitude }))
  for (const [name, c] of Object.entries(targets)) {
    const p = photos.find((x) => x.name === name)
    if (!p) throw new Error(`no photo ${name}`)
    for (const ch of assignCoords(photos, file, [p.id], c)) photos[ch.id] = ch
  }
  const items = photos
    .filter((p) => p.modified)
    .map((p) => ({ photo: p, source: folder.sources[p.id]!, old: file[p.id]?.coords ?? null }))
  return savePhotos(et, items, log)
}

const near = (c: LatLon | null | undefined, expected: LatLon): void => {
  expect(c?.lat).toBeCloseTo(expected.lat, 6)
  expect(c?.lon).toBeCloseTo(expected.lon, 6)
}

describe.skipIf(!hasMaster)('saving the test photos (master set, make-project.md, § 7)', () => {
  const tmp = tempDir()
  const dir = tmp.dir
  const log = memoryLog()
  let before: ScannedFolder
  let after: ScannedFolder
  let outcome: SaveOutcome
  const hashes: Record<string, string> = {}
  let xmpBefore: Record<string, unknown>

  const targets: Record<string, LatLon> = {
    'without-coord.jpg': { lat: -33.8568, lon: 151.2153 },
    'with-coord.jpg': { lat: 40.7128, lon: -74.006 },
    'HEIC-xmp-coord.HEIC': { lat: 48.8584, lon: 2.2945 },
    'dng.dng': { lat: 51.5007, lon: -0.1246 },
    'cr2-no-xmp.CR2': { lat: 35.6586, lon: 139.7454 },
    'cr2-xmp-coord.CR2': { lat: -22.9519, lon: -43.2105 },
    'IMG_2743.JPG': { lat: 41.8902, lon: 12.4922 },
    'png.png': { lat: 1.5, lon: 2.5 },
    'tiff.tiff': { lat: -1.5, lon: -2.5 },
    'readonly.jpg': { lat: 10, lon: 20 }
  }

  beforeAll(async () => {
    await copyMaster(dir)
    copyFileSync(join(dir, 'without-coord.jpg'), join(dir, 'readonly.jpg'))
    chmodSync(join(dir, 'readonly.jpg'), 0o444)
    for (const n of ['cr2-no-xmp.CR2', 'cr2-xmp-coord.CR2', 'IMG_2743.CR2']) hashes[n] = sha(join(dir, n))
    xmpBefore = await otherXmpTags(join(dir, 'cr2-xmp-coord.xmp'))
    before = await scanFolder(dir, et)
    outcome = await assignAndSave(before, targets, log)
    after = await scanFolder(dir, et)
  })
  afterAll(() => {
    chmodSync(join(dir, 'readonly.jpg'), 0o666)
    tmp.remove()
  })

  const byName = (f: ScannedFolder, n: string): Photo => f.photos.find((p) => p.name === n)!

  it('the read-only file is in the error list, all others are written (§ 6.8)', () => {
    expect(outcome.failed.map((f) => f.name)).toEqual(['readonly.jpg'])
    expect(outcome.failed[0]!.error).toMatch(/read-only/)
    expect(outcome.saved).toHaveLength(Object.keys(targets).length - 1)
    for (const s of outcome.saved) expect(s.photo.modified).toBe(false)
  })

  it('after saving and reopening the folder the coordinates are the same', () => {
    for (const [name, c] of Object.entries(targets)) {
      if (name === 'readonly.jpg') continue
      near(byName(after, name).coords, c)
      // The photos read back right after saving show the same (§ 6.8).
      near(outcome.saved.find((s) => s.photo.name === name)?.photo.coords, c)
    }
    expect(byName(after, 'readonly.jpg').coords).toBeNull()
  })

  it('JPEG, HEIC, DNG, PNG, TIFF: coordinates in the file itself', async () => {
    for (const n of ['without-coord.jpg', 'with-coord.jpg', 'HEIC-xmp-coord.HEIC', 'dng.dng', 'png.png', 'tiff.tiff']) {
      const [rec] = await et.json(['-n', '-G0', '-EXIF:GPSLatitude', '-EXIF:GPSLongitude', '-EXIF:GPSLatitudeRef', join(dir, n)])
      const lat = Number(rec!['EXIF:GPSLatitude']) * (rec!['EXIF:GPSLatitudeRef'] === 'S' ? -1 : 1)
      expect(lat, n).toBeCloseTo(targets[n]!.lat, 6)
    }
    expect(existsSync(join(dir, 'dng.xmp'))).toBe(false)
  })

  it('HEIC: its sidecar with coordinates is updated too, so § 3.7 reads the new ones', () => {
    expect(byName(after, 'HEIC-xmp-coord.HEIC').coordSource).toBe('sidecar')
  })

  it('CR2: only IMG_xxxx.xmp is written, the RAW is not changed', () => {
    expect(existsSync(join(dir, 'cr2-no-xmp.xmp'))).toBe(true)
    expect(byName(after, 'cr2-no-xmp.CR2').coordSource).toBe('sidecar')
    expect(byName(after, 'cr2-xmp-coord.CR2').coordSource).toBe('sidecar')
    for (const n of ['cr2-no-xmp.CR2', 'cr2-xmp-coord.CR2', 'IMG_2743.CR2']) expect(sha(join(dir, n)), n).toBe(hashes[n])
  })

  it('the earlier content of an existing XMP is kept', async () => {
    expect(await otherXmpTags(join(dir, 'cr2-xmp-coord.xmp'))).toEqual(xmpBefore)
  })

  it('RAW+JPEG pair: writing the JPEG does not create or change the RAW sidecar (§ 3.7)', () => {
    expect(existsSync(join(dir, 'IMG_2743.xmp'))).toBe(false)
    expect(byName(after, 'IMG_2743.CR2').coords).toBeNull()
  })

  it('no *_original copies and no exiftool temp files are left', () => {
    const junk = readdirSync(dir).filter((n) => /_original$|_exiftool_tmp$/.test(n))
    expect(junk).toEqual([])
  })

  it('the log has old and new coordinates of every written file (§ 6.9)', () => {
    const lines = log.lines.filter((l) => l.startsWith('info Coordinates written'))
    expect(lines).toHaveLength(outcome.saved.length)
    const withCoord = lines.find((l) => l.includes('with-coord.jpg'))!
    expect(withCoord).toMatch(/old: 52\.120741, 21\.362536; new: 40\.712800, -74\.006000/)
    expect(lines.find((l) => l.includes('without-coord.jpg'))).toMatch(/old: none; new: -33\.856800, 151\.215300/)
    expect(log.lines.some((l) => l.startsWith('error') && l.includes('readonly.jpg'))).toBe(true)
  })
})

describe('saving generated cases', () => {
  const tmp = tempDir()
  afterAll(() => tmp.remove())

  it('embedded XMP with coordinates is updated together with EXIF (§ 6.3)', async () => {
    const file = join(tmp.dir, 'xmp-inside.jpg')
    await makeJpeg(file)
    await writeTags(et, file, ['-n', '-XMP-exif:GPSLatitude=1', '-XMP-exif:GPSLongitude=2'])
    const folder = await scanFolder(tmp.dir, et)
    expect(folder.sources[0]!.xmpCoords).toBe(true)
    const outcome = await assignAndSave(folder, { 'xmp-inside.jpg': { lat: -45.25, lon: -60.75 } }, memoryLog())
    expect(outcome.failed).toEqual([])
    const again = await scanFolder(tmp.dir, et)
    expect(again.photos[0]!.coordSource).toBe('xmp')
    near(again.photos[0]!.coords, { lat: -45.25, lon: -60.75 })
    const [rec] = await et.json(['-n', '-G0', '-EXIF:GPSLatitude', '-EXIF:GPSLatitudeRef', file])
    expect(rec!['EXIF:GPSLatitude']).toBeCloseTo(45.25, 6)
    expect(rec!['EXIF:GPSLatitudeRef']).toBe('S')
  })

  it('subfolders: photos with the same name in different folders keep their own coordinates (§ 3.2)', async () => {
    const root = join(tmp.dir, 'nested')
    const deep = join(root, 'b', 'deeper')
    mkdirSync(join(root, 'a'), { recursive: true })
    mkdirSync(deep, { recursive: true })
    await makeJpeg(join(root, 'top.jpg'))
    await makeJpeg(join(root, 'a', 'same.jpg'))
    await makeJpeg(join(deep, 'same.jpg'))

    // Without subfolders only the folder itself is read.
    expect((await scanFolder(root, et)).photos.map((p) => p.name)).toEqual(['top.jpg'])

    const folder = await scanFolder(root, et, { subfolders: true })
    const a = join('a', 'same.jpg')
    const b = join('b', 'deeper', 'same.jpg')
    expect(folder.photos.map((p) => p.name).sort()).toEqual([a, b, 'top.jpg'].sort())
    const outcome = await assignAndSave(folder, { [a]: { lat: 10, lon: 20 }, [b]: { lat: -30, lon: -40 } }, memoryLog())
    expect(outcome.failed).toEqual([])
    // Read back after writing by the whole path, not by the file name.
    const byName = new Map(outcome.saved.map((s) => [s.photo.name, s.photo.coords]))
    near(byName.get(a), { lat: 10, lon: 20 })
    near(byName.get(b), { lat: -30, lon: -40 })
    const again = await scanFolder(root, et, { subfolders: true })
    near(again.photos.find((p) => p.name === a)?.coords, { lat: 10, lon: 20 })
    near(again.photos.find((p) => p.name === b)?.coords, { lat: -30, lon: -40 })
  })

  it('Del: coordinates, altitude and address are removed from EXIF, XMP, IPTC and the sidecar (§ 6.6)', async () => {
    const dir = join(tmp.dir, 'del')
    mkdirSync(dir)
    const file = join(dir, 'full.jpg')
    await makeJpeg(file)
    await writeTags(et, file, [
      '-n',
      '-EXIF:GPSLatitude=10',
      '-EXIF:GPSLatitudeRef=N',
      '-EXIF:GPSLongitude=20',
      '-EXIF:GPSLongitudeRef=E',
      '-EXIF:GPSAltitude=300',
      '-XMP-exif:GPSLatitude=10',
      '-XMP-exif:GPSLongitude=20',
      '-XMP-photoshop:City=Lviv',
      '-IPTC:City=Lviv',
      '-EXIF:Make=Canon'
    ])
    const side = join(dir, 'side.jpg')
    await makeJpeg(side)
    await writeTags(et, join(dir, 'side.xmp'), ['-n', '-XMP-exif:GPSLatitude=1', '-XMP-exif:GPSLongitude=2', '-XMP-photoshop:Country=UA'])

    const folder = await scanFolder(dir, et)
    expect(folder.photos.every((p) => p.coords)).toBe(true)
    const photos = [...folder.photos]
    for (const ch of assignCoords(photos, photos.map((p) => ({ coords: p.coords, address: p.address, altitude: p.altitude })), photos.map((p) => p.id), null)) photos[ch.id] = ch
    const items = photos.map((p) => ({ photo: p, source: folder.sources[p.id]!, old: folder.photos[p.id]!.coords }))
    const log = memoryLog()
    const outcome = await savePhotos(et, items, log)
    expect(outcome.failed).toEqual([])
    expect(outcome.saved.map((s) => s.photo.coords)).toEqual([null, null])
    expect(log.lines.filter((l) => l.includes('Coordinates removed'))).toHaveLength(2)

    const [rec] = await et.json(['-G0', '-GPS:all', '-XMP:all', '-IPTC:all', '-EXIF:Make', file])
    expect(Object.keys(rec!).filter((k) => /GPS|City/.test(k))).toEqual([])
    // Other tags stay.
    expect(rec!['EXIF:Make']).toBe('Canon')
    const [sideRec] = await et.json(['-G0', '-XMP:all', join(dir, 'side.xmp')])
    expect(Object.keys(sideRec!).filter((k) => /GPS|Country/.test(k))).toEqual([])
    expect((await scanFolder(dir, et)).photos.map((p) => p.coords)).toEqual([null, null])
  })

  it('the address (Cyrillic) is written to XMP and read back; old IPTC place names go (§ 5.5)', async () => {
    const dir = join(tmp.dir, 'address')
    mkdirSync(dir)
    const file = join(dir, 'a.jpg')
    await makeJpeg(file)
    await writeTags(et, file, ['-IPTC:City=Old City', '-IPTC:Country-PrimaryLocationName=Old Country'])
    const folder = await scanFolder(dir, et)
    expect(folder.photos[0]!.address).toMatchObject({ city: 'Old City' })

    const LVIV = { country: 'Україна', countryCode: 'UA', state: 'Львівська область', city: 'Львів', location: 'площа Ринок, 1' }
    const photos = [...folder.photos]
    const meta = photos.map((p) => ({ coords: p.coords, address: p.address, altitude: p.altitude }))
    for (const ch of assignCoords(photos, meta, [0], { lat: 49.8419, lon: 24.0315 })) photos[ch.id] = ch
    for (const ch of assignAddress(photos, meta, [0], LVIV)) photos[ch.id] = ch
    const outcome = await savePhotos(et, [{ photo: photos[0]!, source: folder.sources[0]!, old: null }], memoryLog())
    expect(outcome.failed).toEqual([])
    expect(outcome.saved[0]!.photo.address).toEqual(LVIV)
    const [rec] = await et.json(['-G0', '-IPTC:all', file])
    expect(Object.keys(rec!).filter((k) => k.startsWith('IPTC:'))).toEqual([])
    expect((await scanFolder(dir, et)).photos[0]!.address).toEqual(LVIV)
  })

  it('the altitude is written with the coordinates and read back; below sea level too (§ 5.6)', async () => {
    const dir = join(tmp.dir, 'altitude')
    mkdirSync(dir)
    await makeJpeg(join(dir, 'a.jpg'))
    await makeJpeg(join(dir, 'b.jpg'))
    const folder = await scanFolder(dir, et)
    const photos = [...folder.photos]
    const meta = photos.map((p) => ({ coords: p.coords, address: p.address, altitude: p.altitude }))
    for (const ch of assignCoords(photos, meta, [0, 1], { lat: 31.5, lon: 35.5 })) photos[ch.id] = ch
    for (const ch of assignAltitude(photos, meta, [0], 1801)) photos[ch.id] = ch
    for (const ch of assignAltitude(photos, meta, [1], -430.5)) photos[ch.id] = ch
    const items = photos.map((p) => ({ photo: p, source: folder.sources[p.id]!, old: null }))
    const outcome = await savePhotos(et, items, memoryLog())
    expect(outcome.failed).toEqual([])
    expect(outcome.saved.map((s) => s.photo.altitude).sort()).toEqual([-430.5, 1801].sort())
    const again = await scanFolder(dir, et)
    expect(again.photos.map((p) => p.altitude).sort()).toEqual([-430.5, 1801].sort())
  })

  it('JPEG XL: coordinates, address and altitude in the file itself, the picture is the same (§ 3.3.2)', async () => {
    const dir = join(tmp.dir, 'jxl')
    mkdirSync(dir)
    writeFileSync(join(dir, 'boxes.jxl'), jxlFile())
    writeFileSync(join(dir, 'bare.jxl'), JXL_CODESTREAM)
    const before = await scanFolder(dir, et)
    expect(before.photos).toHaveLength(2)
    expect(before.photos.every((p) => !p.error && !p.coords)).toBe(true)
    const place = { lat: -33.8568, lon: 151.2153 }
    const address = { country: 'Україна', countryCode: 'UA', state: 'Львівська область', city: 'Львів', location: 'площа Ринок, 1' }
    const photos = [...before.photos]
    const meta = photos.map((p) => ({ coords: p.coords, address: p.address, altitude: p.altitude }))
    for (const ch of assignCoords(photos, meta, [0, 1], place)) photos[ch.id] = ch
    for (const ch of assignAddress(photos, meta, [0, 1], address)) photos[ch.id] = ch
    for (const ch of assignAltitude(photos, meta, [0, 1], 12.5)) photos[ch.id] = ch
    const items = photos.map((p) => ({ photo: p, source: before.sources[p.id]!, old: null }))
    expect((await savePhotos(et, items, memoryLog())).failed).toEqual([])
    const after = await scanFolder(dir, et)
    for (const p of after.photos) {
      near(p.coords, place)
      expect(p.address, p.name).toEqual(address)
      expect(p.altitude, p.name).toBe(12.5)
      expect(readFileSync(p.path).includes(JXL_CODESTREAM), p.name).toBe(true)
    }
    expect(readdirSync(dir).sort()).toEqual(['bare.jxl', 'boxes.jxl'])
  })

  it('a Samsung JPEG without the end-of-image marker is repaired and written; with a damaged Samsung block it is not (§ 6.3)', async () => {
    const t = tempDir()
    try {
      const good = join(t.dir, 'pano.jpg')
      const bad = join(t.dir, 'bad.jpg')
      await makeJpeg(good)
      const jpeg = readFileSync(good)
      const open = jpeg.subarray(0, jpeg.length - 2)
      writeFileSync(good, Buffer.concat([open, samsungTrailer()]))
      const block = samsungTrailer()
      block[block.indexOf('SEFH') + 16]! ^= 1
      const broken = Buffer.concat([open, block])
      writeFileSync(bad, broken)
      const folder = await scanFolder(t.dir, et)
      const at = { lat: 49.5, lon: 36.25 }
      const lines: string[] = []
      const items = folder.photos.map((p, i) => ({ photo: { ...p, coords: at, modified: true }, source: folder.sources[i]!, old: null }))
      const out = await savePhotos(et, items, { info: (m) => lines.push(m), error: () => {} })
      expect(out.saved.map((s) => s.photo.name)).toEqual(['pano.jpg'])
      expect(out.saved[0]!.photo.coords).toEqual(at)
      expect(out.failed.map((f) => f.name)).toEqual(['bad.jpg'])
      expect(lines.some((l) => l.startsWith('Repaired: ') && l.includes('pano.jpg'))).toBe(true)
      expect(readFileSync(bad).equals(broken)).toBe(true)
      // The picture data is byte for byte the same, now with its end marker; the block is kept.
      const after = readFileSync(good)
      const sos = jpeg.indexOf(Buffer.from([0xff, 0xda]))
      expect(after.includes(Buffer.concat([jpeg.subarray(sos), samsungTrailer()]))).toBe(true)
      expect(readdirSync(t.dir).sort()).toEqual(['bad.jpg', 'pano.jpg'])
    } finally {
      t.remove()
    }
  })

  it('a leftover exiftool temp file does not block writing and is removed', async () => {
    const file = join(tmp.dir, 'leftover.jpg')
    await makeJpeg(file)
    copyFileSync(file, `${file}_exiftool_tmp`)
    const folder = await scanFolder(tmp.dir, et)
    const outcome = await assignAndSave(folder, { 'leftover.jpg': { lat: 5, lon: 6 } }, memoryLog())
    expect(outcome.failed).toEqual([])
    expect(existsSync(`${file}_exiftool_tmp`)).toBe(false)
  })
})
