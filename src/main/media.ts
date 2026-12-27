import { open, stat } from 'node:fs/promises'
import { extname } from 'node:path'

/** The file is read by pieces of this size. */
export const VIDEO_CHUNK = 512 * 1024

/** The bytes asked for: from `start` to `end`, both included. */
export interface ByteRange {
  start: number
  end: number
}

/**
 * The `Range` header of a video player: null — the whole file is asked for; 'bad' — outside the
 * file.
 */
export function byteRange(header: string | null, size: number): ByteRange | 'bad' | null {
  const m = header ? /^bytes=(\d*)-(\d*)$/.exec(header) : null
  if (!m || (!m[1] && !m[2])) return null
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]))
  const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  if (start >= size || start > end) return 'bad'
  return { start, end }
}

const TYPES: Record<string, string> = { '.mkv': 'video/x-matroska', '.webm': 'video/webm', '.avi': 'video/x-msvideo' }

/**
 * A video file for the player of the photo view (tz.md, § 4.14). It is read by pieces as the player
 * takes them and is not kept open between them: it may be large, and it must be free to be written.
 * `ready` is waited for before each piece (files being written now).
 */
export async function serveVideoFile(path: string, header: string | null, ready: () => Promise<void> = async () => {}): Promise<Response> {
  await ready()
  const { size } = await stat(path)
  const range = byteRange(header ?? 'bytes=0-', size) ?? { start: 0, end: size - 1 }
  if (range === 'bad') return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } })
  let at = range.start
  const body = new ReadableStream<Uint8Array>(
    {
      async pull(c) {
        if (at > range.end) return c.close()
        await ready()
        const piece = await readPiece(path, at, Math.min(VIDEO_CHUNK, range.end - at + 1))
        if (!piece.length) return c.error(new Error(`${path} became shorter`))
        at += piece.length
        c.enqueue(piece)
      }
    },
    { highWaterMark: 1 }
  )
  return new Response(body, {
    // The whole range is promised at once: Chromium does not open a file by shorter answers.
    status: 206,
    headers: {
      'content-type': TYPES[extname(path).toLowerCase()] ?? 'video/mp4',
      'accept-ranges': 'bytes',
      'cache-control': 'no-store',
      'content-range': `bytes ${range.start}-${range.end}/${size}`,
      'content-length': String(range.end - range.start + 1)
    }
  })
}

async function readPiece(path: string, from: number, length: number): Promise<Uint8Array> {
  const file = await open(path, 'r')
  try {
    const data = new Uint8Array(length)
    const { bytesRead } = await file.read(data, 0, length, from)
    return data.subarray(0, bytesRead)
  } finally {
    await file.close()
  }
}
