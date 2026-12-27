import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { cp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { ExifTool } from '../../src/main/exiftool'

/**
 * A folder of test data in `data` next to the project (D:\dev\data for D:\dev\geophotos), or one
 * level higher (C:\dev\data for C:\dev\Claude\geophotos).
 */
function dataDir(sub: string): string {
  const near = resolve(import.meta.dirname, '../../../data', sub)
  const far = resolve(import.meta.dirname, '../../../../data', sub)
  return existsSync(near) || !existsSync(far) ? near : far
}

/**
 * Real test photos (make-project.md, § 7): `geophotos-testdata\master` (first computer) or
 * `geophotos\photo-sample\master` (second one). Tests that need them are skipped if absent.
 */
export const MASTER_DIR =
  process.env['GEOPHOTOS_TEST_DIR'] ??
  [dataDir('geophotos-testdata/master'), dataDir('geophotos/photo-sample/master')].find((d) => existsSync(d)) ??
  dataDir('geophotos-testdata/master')

export const hasMaster = existsSync(MASTER_DIR) && readdirSync(MASTER_DIR).length > 0

/**
 * The user's sample videos (tz.md, § 3.3.6; make-project.md, § 7): read only, never changed.
 * Tests that need them are skipped if absent.
 */
export const VIDEO_DIR = process.env['GEOPHOTOS_VIDEO_DIR'] ?? dataDir('geophotos/video-sample')

export const hasVideos = existsSync(VIDEO_DIR) && readdirSync(VIDEO_DIR).length > 0

export const EXIFTOOL = process.env['GEOPHOTOS_EXIFTOOL'] ?? 'exiftool'

export function newExifTool(): ExifTool {
  return new ExifTool(EXIFTOOL)
}

/** A fresh temporary folder; removed by the returned function. */
export function tempDir(): { dir: string; remove: () => void } {
  const dir = mkdtempSync(join(tmpdir(), 'geophotos-test-'))
  return { dir, remove: () => rmSync(dir, { recursive: true, force: true }) }
}

/** Copies the master set: tests never touch the originals. */
export async function copyMaster(dir: string): Promise<void> {
  await cp(MASTER_DIR, dir, { recursive: true })
}

/** A small JPEG; metadata is then written by exiftool. */
export async function makeJpeg(path: string): Promise<void> {
  await sharp({ create: { width: 64, height: 48, channels: 3, background: '#4080c0' } })
    .jpeg()
    .toFile(path)
}

/** Writes tags with exiftool, without leaving *_original copies. */
export async function writeTags(et: ExifTool, file: string, tags: string[]): Promise<void> {
  const { stdout, stderr } = await et.run(['-overwrite_original', ...tags, file])
  if (!/1 image files? (updated|created)/.test(stdout.toString())) {
    throw new Error(`exiftool write failed: ${stdout.toString()} ${stderr}`)
  }
}

/** A small JPEG XL picture, 32 × 24, as a bare codestream: the image library cannot make one. */
export const JXL_CODESTREAM = Buffer.from(
  '/wrFBgAVSAAsBTF19BLGZnthkJBwgmyKVWTPm5+8sG+lb/FILnQ6DnnPhHHIBEPYGBpqLdwBACqkQCpsVSTz8nIyJ8abGIwBnBQA6CZtBB8w7q' +
  'wvU9YjfnvMAE50x0Wm5u9rW8QwUaSideubZDBh1SKOzAQmG/0oLZukTPBwYwF9jHiudDTnYcPgGT3nq6DFq03RifjkWXP/t20nuiUB8KLXRuTM' +
  'GyaQzZkW5+oLkkctq0wawQy6xWHyWMqAAT5fnWeXnWD4La7y/AXOyojh+CrqGatAuFDq0nOI1MOet+d9o/oukQAIXAzRQ3Afuawx9zCXj9EsJq' +
  'DS1ScHPHDwn3cIxngM92l6VXANUOB6H50j4gKWXMn04/AdjfztOhRCC/yfRu5A7H/He5h2DH3uuzoMTsT8ts4w48ZZ67296FIikIz3O/dk9NlA' +
  'Io+wlQpa4nt1eH8=',
  'base64'
)

/** The same picture in the container of JPEG XL, as cameras and Lightroom write it. */
export function jxlFile(): Buffer {
  const box = (type: string, data: Buffer): Buffer => {
    const head = Buffer.alloc(8)
    head.writeUInt32BE(8 + data.length)
    head.write(type, 4, 'latin1')
    return Buffer.concat([head, data])
  }
  return Buffer.concat([
    box('JXL ', Buffer.from([0x0d, 0x0a, 0x87, 0x0a])),
    box('ftyp', Buffer.from('jxl \0\0\0\0jxl ', 'latin1')),
    box('jxlc', JXL_CODESTREAM)
  ])
}
