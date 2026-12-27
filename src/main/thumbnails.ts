import { readFile } from 'node:fs/promises'
import sharp, { type Sharp } from 'sharp'
import type { ExifTool } from './exiftool'
import type { PhotoSource } from './folder'

/** Longest side of a thumbnail, px: strip thumbnails are ~120 px, ×2 for high-DPI screens. */
export const THUMB_SIZE = 320

/** Longest side of the photo view image, px: enough for a large screen, fast to make. */
export const LARGE_SIZE = 2560

/** Large images kept in memory: the current photo and its neighbours. */
const LARGE_CACHE = 6

/** Applies EXIF orientation 1–8 explicitly (embedded previews carry none of their own). */
function orient(img: Sharp, orientation: number): Sharp {
  switch (orientation) {
    case 2: return img.flop()
    case 3: return img.rotate(180)
    case 4: return img.flip()
    case 5: return img.rotate(90).flop()
    case 6: return img.rotate(90)
    case 7: return img.rotate(270).flop()
    case 8: return img.rotate(270)
    default: return img
  }
}

function resized(img: Sharp, size: number): Promise<Buffer> {
  return img
    .resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: size > THUMB_SIZE ? 88 : 82 })
    .toBuffer()
}

/**
 * The thumbnail the system shows for a file (Explorer's, tz.md, § 3.3.6), as an image file
 * (PNG); throws when there is none. Given by main: it needs Electron.
 */
export type SystemThumbnail = (path: string, size: number) => Promise<Buffer>

const noSystemThumbnail: SystemThumbnail = () => Promise.reject(new Error('no system thumbnails'))

/** A JPEG of a JPEG XL file, its longest side at most `size` (jxl-decoder.ts). Given by main: it needs Electron. */
export type JxlImage = (path: string, size: number) => Promise<Buffer>

const noJxlImage: JxlImage = () => Promise.reject(new Error('no JPEG XL decoder'))

/** Makes one thumbnail JPEG (tz.md, § 3.3.4). Throws when the photo cannot be shown. */
export function makeThumbnail(source: PhotoSource, exiftool: ExifTool, system = noSystemThumbnail, jxl = noJxlImage): Promise<Buffer> {
  return makeImage(source, exiftool, THUMB_SIZE, system, jxl)
}

/**
 * A JPEG of the photo with the given longest side, from the same source as the thumbnail
 * (§ 3.3.4: RAW, DNG and HEIC — their embedded preview; videos — the system's frame).
 * Throws when the photo cannot be shown.
 */
export async function makeImage(
  source: PhotoSource,
  exiftool: ExifTool,
  size: number,
  system = noSystemThumbnail,
  jxl = noJxlImage
): Promise<Buffer> {
  const toThumb = (img: Sharp): Promise<Buffer> => resized(img, size)
  if (source.preview === 'system') {
    return toThumb(sharp(await system(source.path, size), { failOn: 'none' }))
  }
  if (source.preview === 'jxl') return jxl(source.path, size)
  if (source.preview === 'image') {
    // Read into memory: avoids any trouble with non-Latin paths in the image library.
    return toThumb(sharp(await readFile(source.path), { failOn: 'none' }).rotate())
  }
  if (source.previewTag) {
    const jpeg = await exiftool.binary(source.path, source.previewTag)
    if (jpeg) return toThumb(orient(sharp(jpeg, { failOn: 'none' }), source.orientation))
  }
  if (source.preview === 'heic') {
    const { default: decode } = await import('heic-decode')
    const { width, height, data } = await decode({ buffer: await readFile(source.path) })
    return toThumb(sharp(Buffer.from(data.buffer), { raw: { width, height, channels: 4 } }))
  }
  throw new Error('no embedded preview')
}

/** The photo at its full size (zooming in the photo view, tz.md, § 4.14.1): bytes and their type. */
export interface FullImage {
  data: Buffer
  type: string
}

/** Formats the window shows itself: such a file is given as it is, without decoding. */
const NATIVE: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' }

/** Full images kept in memory: the current photo and the one before. */
const FULL_CACHE = 2

const longest = (meta: { width?: number; height?: number }): number => Math.max(meta.width ?? 0, meta.height ?? 0)

const fullJpeg = async (img: Sharp): Promise<FullImage> => ({ data: await img.jpeg({ quality: 90 }).toBuffer(), type: 'image/jpeg' })

/**
 * The largest image of the photo there is, for zooming in the photo view (tz.md, § 4.14.1
 * «Увеличение в просмотре фото»): JPEG and PNG — the file itself; RAW and DNG — the largest
 * embedded image; HEIC — the decoded picture; JPEG XL — the file, the window reads it. Null when the image of the photo view
 * (`LARGE_SIZE`) already is all there is, and for videos. Throws when the photo cannot be read.
 */
export async function makeFull(source: PhotoSource, exiftool: ExifTool): Promise<FullImage | null> {
  if (source.preview === 'jxl') return { data: await readFile(source.path), type: 'image/jxl' }
  if (source.preview === 'image') {
    const file = await readFile(source.path)
    const meta = await sharp(file, { failOn: 'none' }).metadata()
    if (longest(meta) <= LARGE_SIZE) return null
    const type = meta.format ? NATIVE[meta.format] : undefined
    // The window turns a JPEG by its EXIF orientation itself.
    return type ? { data: file, type } : fullJpeg(sharp(file, { failOn: 'none' }).rotate())
  }
  if (source.preview === 'embedded') {
    const tag = source.fullTag ?? source.previewTag
    if (!tag) return null
    const jpeg = await exiftool.binary(source.path, tag)
    if (!jpeg) return null
    const meta = await sharp(jpeg, { failOn: 'none' }).metadata()
    if (longest(meta) <= LARGE_SIZE && tag === source.previewTag) return null
    // Embedded images carry no orientation of their own.
    return source.orientation === 1 ? { data: jpeg, type: 'image/jpeg' } : fullJpeg(orient(sharp(jpeg, { failOn: 'none' }), source.orientation))
  }
  if (source.preview === 'heic') {
    const { default: decode } = await import('heic-decode')
    const { width, height, data } = await decode({ buffer: await readFile(source.path) })
    // Without an embedded preview the photo view was made from this same picture.
    if (Math.max(width, height) <= LARGE_SIZE && !source.previewTag) return null
    return fullJpeg(sharp(Buffer.from(data.buffer), { raw: { width, height, channels: 4 } }))
  }
  return null
}

/**
 * Thumbnails on demand with a small cache and a limit on parallel work,
 * so scrolling through hundreds of photos does not start hundreds of decodes at once.
 */
export class ThumbnailService {
  private cache = new Map<string, Promise<Buffer>>()
  /** Large images, least recently used first. */
  private large = new Map<string, Promise<Buffer>>()
  /** Full images, least recently used first. */
  private full = new Map<string, Promise<FullImage | null>>()
  private running = 0
  private waiting: (() => void)[] = []

  /** How many thumbnails are made at once: a number, or asked each time (it follows the exiftool processes). */
  constructor(
    private readonly exiftool: ExifTool,
    private readonly parallel: number | (() => number) = 3,
    private readonly system = noSystemThumbnail,
    private readonly jxl = noJxlImage
  ) {}

  get(source: PhotoSource): Promise<Buffer> {
    let p = this.cache.get(source.path)
    if (!p) {
      p = this.limited(() => makeThumbnail(source, this.exiftool, this.system, this.jxl))
      this.cache.set(source.path, p)
    }
    return p
  }

  /** The image of the photo view: not queued behind the strip thumbnails, a few kept in memory. */
  getLarge(source: PhotoSource): Promise<Buffer> {
    let p = this.large.get(source.path)
    if (p) {
      this.large.delete(source.path)
    } else {
      p = makeImage(source, this.exiftool, LARGE_SIZE, this.system, this.jxl)
      p.catch(() => this.large.delete(source.path))
    }
    this.large.set(source.path, p)
    while (this.large.size > LARGE_CACHE) this.large.delete(this.large.keys().next().value!)
    return p
  }

  /** The full image of the photo view's zoom (tz.md, § 4.14.1); null — the large image is all there is. */
  getFull(source: PhotoSource): Promise<FullImage | null> {
    let p = this.full.get(source.path)
    if (p) {
      this.full.delete(source.path)
    } else {
      p = makeFull(source, this.exiftool)
      p.catch(() => this.full.delete(source.path))
    }
    this.full.set(source.path, p)
    while (this.full.size > FULL_CACHE) this.full.delete(this.full.keys().next().value!)
    return p
  }

  /** A file changed (Tools → Utilities): its images are made again. */
  forget(path: string): void {
    this.cache.delete(path)
    this.large.delete(path)
    this.full.delete(path)
  }

  clear(): void {
    this.cache.clear()
    this.large.clear()
    this.full.clear()
  }

  private async limited<T>(job: () => Promise<T>): Promise<T> {
    const limit = typeof this.parallel === 'number' ? this.parallel : this.parallel()
    if (this.running >= limit) await new Promise<void>((r) => this.waiting.push(r))
    this.running++
    try {
      return await job()
    } finally {
      this.running--
      this.waiting.shift()?.()
    }
  }
}
