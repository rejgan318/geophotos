import { describe, expect, it } from 'vitest'
import type { LatLon, Photo } from '@shared/photo'
import type { PhotoSource } from '../../src/main/folder'
import { fileMetaOf, filesOfItem, itemName, joinPairs, pathsOf, shownSource, splitPair, type Entry } from '../../src/main/raw-jpeg'

const A = { lat: 49.84, lon: 24.03 }
const B = { lat: 48.86, lon: 2.34 }

function entry(path: string, coords: LatLon | null = null, more: Partial<Photo> = {}): Entry {
  const photo: Photo = {
    id: 0, name: path.split('\\').at(-1)!, path, date: '2026-05-01 10:00:00', dateSource: 'shot', coords,
    coordSource: coords ? 'exif' : null, address: null, altitude: null, modified: false, size: 10, ...more
  }
  const raw = /\.(cr2|dng)$/i.test(path)
  const source: PhotoSource = {
    path, write: /\.cr2$/i.test(path) ? 'xmp' : 'file', xmpCoords: false, sidecar: null, preview: raw ? 'embedded' : 'image',
    previewTag: null, orientation: 1, live: null
  }
  return { photo, source, fileMeta: fileMetaOf(photo) }
}
const names = (list: Entry[]): string[] => list.map((e) => e.photo.name)

describe('RAW+JPEG pairs (tz.md, § 3.4)', () => {
  it('one name in one folder: one item, whatever the case; others stay by themselves', () => {
    const list = ['D:\\t\\IMG_1.CR2', 'D:\\t\\img_1.jpg', 'D:\\t\\IMG_2.jpg', 'D:\\u\\IMG_1.jpg', 'D:\\t\\IMG_3.CR2', 'D:\\t\\IMG_1.mov'].map((p) => entry(p))
    const items = joinPairs(list)
    expect(names(items)).toEqual(['IMG_1.CR2 + JPG', 'IMG_2.jpg', 'IMG_1.jpg', 'IMG_3.CR2', 'IMG_1.mov'])
    expect(pathsOf(items[0]!)).toEqual(['D:\\t\\IMG_1.CR2', 'D:\\t\\img_1.jpg'])
    expect(shownSource(items[0]!.source).path).toBe('D:\\t\\img_1.jpg')
    expect(items[0]!.photo.size).toBe(20)
    expect(itemName('D:\\', items[0]!)).toBe('t\\IMG_1.CR2 + JPG')
    // Again: nothing changes; a file of the pair by itself goes.
    expect(joinPairs([...items, entry('D:\\t\\img_1.jpg')])).toEqual(items)
  })

  it('the RAW that owns the XMP and the JPEG come first; HEIC pairs too', () => {
    const items = joinPairs(['a.dng', 'a.cr2', 'a.heic', 'a.jpg', 'b.dng', 'b.HEIC'].map((p) => entry(`D:\\t\\${p}`)))
    expect(names(items)).toEqual(['a.dng', 'a.cr2 + JPG', 'a.heic', 'b.dng + HEIC'])
  })

  it('what the files hold: the RAW first, what it lacks — from the JPEG', () => {
    const one = (raw: Entry, jpeg: Entry): Entry => joinPairs([raw, jpeg])[0]!
    const raw = 'D:\\t\\a.CR2'
    const jpg = 'D:\\t\\a.jpg'
    expect(one(entry(raw, A), entry(jpg, B, { altitude: 35 })).photo).toMatchObject({ coords: A, altitude: null, modified: false })
    expect(one(entry(raw, A), entry(jpg, A, { altitude: 290 })).photo).toMatchObject({ coords: A, altitude: 290 })
    expect(one(entry(raw), entry(jpg, B, { altitude: 35, direction: 90 })).photo).toMatchObject({ coords: B, coordSource: 'exif', altitude: 35, direction: 90 })
    const late = one(entry(raw, null, { dateSource: 'file', date: '2026-06-01 00:00:00' }), entry(jpg))
    expect(late.photo).toMatchObject({ date: '2026-05-01 10:00:00', dateSource: 'shot' })
  })

  it('unsaved changes stay when the other file joins, and when the pair is taken apart', () => {
    for (const edited of ['cr2', 'jpg']) {
      const list = ['cr2', 'jpg'].map((ext) => {
        const e = entry(`D:\\t\\a.${ext}`)
        return ext === edited ? { ...e, photo: { ...e.photo, coords: B, modified: true } } : e
      })
      const [pair] = joinPairs(list)
      expect(pair!.photo).toMatchObject({ coords: B, modified: true })
      expect(pair!.fileMeta.coords).toBeNull()
      const parts = splitPair(pair!)
      expect(parts.map((e) => [e.photo.path, e.photo.modified])).toEqual([['D:\\t\\a.cr2', true], ['D:\\t\\a.jpg', false]])
      expect(parts.every((e) => !e.source.pair)).toBe(true)
    }
  })

  it('each file has its own source', () => {
    const [pair] = joinPairs([entry('D:\\t\\a.cr2'), entry('D:\\t\\a.jpg')])
    expect(filesOfItem(pair!.photo, pair!.source).map((f) => [f.source.path, f.source.write])).toEqual([['D:\\t\\a.cr2', 'xmp'], ['D:\\t\\a.jpg', 'file']])
  })
})
