import { readFile } from 'node:fs/promises'
import { BrowserWindow, session } from 'electron'
import { THUMB_SCHEME } from '@shared/ipc'

/** The hidden page is closed this long after the last picture, ms: it takes memory. */
const IDLE = 30_000

/**
 * Runs in the page: the picture of the file `n`, its longest side at most `size`, as a JPEG. The
 * browser turns it as the file says and brings its colors to sRGB. Text, as the page is not a part
 * of the program's own code.
 */
const DECODE = `async (n, size, quality) => {
  const res = await fetch('/' + n)
  if (!res.ok) throw new Error('HTTP ' + res.status)
  const bitmap = await createImageBitmap(await res.blob())
  const k = Math.min(1, size / Math.max(bitmap.width, bitmap.height))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * k)), Math.max(1, Math.round(bitmap.height * k)))
  const context = canvas.getContext('2d')
  context.imageSmoothingQuality = 'high'
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality })).arrayBuffer())
}`

interface Page {
  w: BrowserWindow
  /** Rejects when the page crashes: a picture being decoded would never come. */
  gone: Promise<never>
}

/**
 * JPEG XL (tz.md, § 3.3.4): the image library does not read it, Chromium does — in a hidden page of
 * its own session, which sees nothing but the files given to it. Made when first needed.
 */
export class JxlDecoder {
  private page: Promise<Page> | null = null
  private readonly files = new Map<number, string>()
  private next = 1
  private idle: NodeJS.Timeout | undefined
  private served = false

  /** The picture as a JPEG, its longest side at most `size`; throws when it cannot be read. */
  readonly decode = async (path: string, size: number): Promise<Buffer> => {
    clearTimeout(this.idle)
    const n = this.next++
    this.files.set(n, path)
    try {
      const { w, gone } = await (this.page ??= this.open())
      const jpeg: unknown = await Promise.race([w.webContents.executeJavaScript(`(${DECODE})(${n}, ${size}, 0.9)`), gone])
      return Buffer.from(jpeg as Uint8Array)
    } finally {
      this.files.delete(n)
      if (!this.files.size) this.idle = setTimeout(() => this.close(), IDLE)
    }
  }

  /** The hidden page goes: also when the main window closes, or the program would not end. */
  close(): void {
    clearTimeout(this.idle)
    const page = this.page
    this.page = null
    void page?.then(({ w }) => w.destroy()).catch(() => undefined)
  }

  private async open(): Promise<Page> {
    const own = session.fromPartition('jxl')
    if (!this.served) {
      this.served = true
      own.protocol.handle(THUMB_SCHEME, async (req) => {
        const name = new URL(req.url).pathname.slice(1)
        if (name === '') return new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
        const path = this.files.get(Number(name))
        if (!path) return new Response(null, { status: 404 })
        return new Response(new Uint8Array(await readFile(path)), { headers: { 'content-type': 'image/jxl', 'cache-control': 'no-store' } })
      })
    }
    const w = new BrowserWindow({
      show: false,
      webPreferences: { session: own, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false }
    })
    const gone = new Promise<never>((_ok, fail) => {
      // A crash on a broken file: the next picture gets a new page.
      w.webContents.once('render-process-gone', () => {
        this.close()
        fail(new Error('the page crashed'))
      })
    })
    gone.catch(() => undefined)
    try {
      await w.loadURL(`${THUMB_SCHEME}://jxl/`)
    } catch (e) {
      w.destroy()
      this.page = null
      throw e
    }
    return { w, gone }
  }
}
