import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { byteRange, serveVideoFile, VIDEO_CHUNK } from '../../src/main/media'
import { readState } from '../../src/main/state'
import { validVideoSound, validWindowAction } from '@shared/ipc'

describe('ranges of a video (tz.md, § 4.14)', () => {
  it('from … to, to the end, the last bytes', () => {
    expect(byteRange('bytes=10-19', 100)).toEqual({ start: 10, end: 19 })
    expect(byteRange('bytes=10-', 100)).toEqual({ start: 10, end: 99 })
    expect(byteRange('bytes=10-500', 100)).toEqual({ start: 10, end: 99 })
    expect(byteRange('bytes=-20', 100)).toEqual({ start: 80, end: 99 })
  })

  it('no range, outside the file', () => {
    expect(byteRange(null, 100)).toBeNull()
    expect(byteRange('bytes=-', 100)).toBeNull()
    expect(byteRange('bytes=100-', 100)).toBe('bad')
    expect(byteRange('bytes=0-', 0)).toBe('bad')
  })
})

describe('a video file by pieces', () => {
  const dir = mkdtempSync(join(tmpdir(), 'geophotos-media-'))
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'a.mov')
  const bytes = Buffer.alloc(VIDEO_CHUNK + 1000, 1).map((_, i) => i % 251)
  writeFileSync(file, bytes)

  it('the whole range is answered, piece after piece', async () => {
    const all = await serveVideoFile(file, 'bytes=0-')
    expect(all.status).toBe(206)
    expect(all.headers.get('content-range')).toBe(`bytes 0-${bytes.length - 1}/${bytes.length}`)
    expect(Buffer.from(await all.arrayBuffer()).equals(readFileSync(file))).toBe(true)
    const part = await serveVideoFile(file, 'bytes=100-299')
    expect(Buffer.from(await part.arrayBuffer()).equals(bytes.subarray(100, 300))).toBe(true)
  })

  it('between the pieces the file is free, and pieces wait while it is written', async () => {
    const copy = join(dir, 'b.mov')
    writeFileSync(copy, bytes)
    let busy = false
    const res = await serveVideoFile(copy, null, async () => {
      while (busy) await new Promise((r) => setTimeout(r, 5))
    })
    const reader = res.body!.getReader()
    expect((await reader.read()).value?.length).toBe(VIDEO_CHUNK)
    busy = true
    renameSync(copy, join(dir, 'c.mov'))
    renameSync(join(dir, 'c.mov'), copy)
    busy = false
    let rest = 0
    for (let r = await reader.read(); !r.done; r = await reader.read()) rest += r.value.length
    expect(rest).toBe(bytes.length - VIDEO_CHUNK)
  })

  it('past the end — 416; no such file — an error', async () => {
    expect((await serveVideoFile(file, `bytes=${bytes.length}-`)).status).toBe(416)
    await expect(serveVideoFile(join(dir, 'none.mov'), null)).rejects.toThrow()
  })
})

describe('the sound of videos', () => {
  it('kept as set; anything else — full volume', () => {
    expect(validVideoSound({ volume: 0.3, muted: true })).toEqual({ volume: 0.3, muted: true })
    for (const v of [undefined, null, 5, { volume: 2 }, { volume: NaN, muted: 'yes' }]) expect(validVideoSound(v)).toEqual({ volume: 1, muted: false })
    expect(validWindowAction({ type: 'videoSound', sound: { volume: 0, muted: false } })).toEqual({ type: 'videoSound', sound: { volume: 0, muted: false } })
  })

  it('a state file of an earlier version has none', () => {
    const dir = mkdtempSync(join(tmpdir(), 'geophotos-state-'))
    writeFileSync(join(dir, 'state.json'), '{"recentFolders":[]}')
    expect(readState(join(dir, 'state.json')).videoSound).toEqual({ volume: 1, muted: false })
    rmSync(dir, { recursive: true, force: true })
  })
})
