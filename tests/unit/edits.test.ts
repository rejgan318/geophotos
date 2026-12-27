import { describe, expect, it } from 'vitest'
import { bearing, destination, roundDirection } from '@shared/aim'
import { assignAddress, assignAltitude, assignCoords, assignTarget, dropOnPhoto, isModified, normalizeCoords, pastePhotoData, photoCounts, photosAt, photosToSave, refetchAfterMove, shiftCoords } from '@shared/edits'
import { validSetCoords, validSetDirection } from '@shared/ipc'
import type { Address, FileMeta, LatLon, Photo } from '@shared/photo'
import { distance } from '@shared/track'

function photo(id: number, coords: LatLon | null, modified = false): Photo {
  return {
    id, name: `p${id}.jpg`, path: `C:\\f\\p${id}.jpg`, date: null, dateSource: 'file',
    coords, coordSource: coords ? 'exif' : null, address: null, altitude: null, modified
  }
}

const A = { lat: 49.84, lon: 24.03 }
const B = { lat: -33.8568, lon: 151.2153 }

describe('a group dragged on the map (tz.md, § 4.7)', () => {
  const near = { lat: 49.84002, lon: 24.03004 }
  const photos = [photo(0, A), photo(1, null), photo(2, A), photo(3, near), photo(4, B)]
  const file = photos.map((p) => ({ coords: p.coords, address: p.address, altitude: p.altitude }))

  it('photos at one point go exactly to the point of the drop; others are not touched', () => {
    // The point of the group is an average: with the noise of floating point.
    const changed = shiftCoords(photos, file, [0, 1, 2], { lat: A.lat + 1e-14, lon: A.lon - 1e-14 }, B)
    expect(changed.map((p) => p.id)).toEqual([0, 2])
    for (const p of changed) {
      expect(p.coords).toEqual(B)
      expect(p.modified).toBe(true)
    }
  })

  it('photos a few metres apart stay as far apart, also at another latitude', () => {
    const to = { lat: 10, lon: 20 }
    const [a, b] = shiftCoords(photos, file, [0, 3], A, to)
    expect(a!.coords).toEqual(to)
    expect(distance(a!.coords!, b!.coords!)).toBeCloseTo(distance(A, near), 1)
  })

  it('a group on the 180th meridian does not fall apart', () => {
    const pair = [photo(0, { lat: 0, lon: 179.99999 }), photo(1, { lat: 0, lon: -179.99999 })]
    const [a, b] = shiftCoords(pair, pair.map((p) => ({ coords: p.coords, address: null, altitude: null })), [0, 1], { lat: 0, lon: 180 }, { lat: 0, lon: 10 })
    expect(a!.coords).toEqual({ lat: 0, lon: 9.99999 })
    expect(b!.coords).toEqual({ lat: 0, lon: 10.00001 })
  })

  it('dropped where it was: nothing changes', () => {
    expect(shiftCoords(photos, file, [0, 2, 3], A, A)).toEqual([])
  })

  it('the request is checked', () => {
    expect(validSetCoords({ ids: [0], coords: B, from: A })).toBe(true)
    expect(validSetCoords({ ids: [0], coords: B, from: { lat: 95, lon: 0 } })).toBe(false)
    expect(validSetCoords({ ids: [0], coords: B, from: null })).toBe(false)
    expect(validSetCoords({ ids: [0], coords: null, from: A })).toBe(false)
  })
})

describe('assigning coordinates (tz.md, §§ 4.5, 4.7)', () => {
  const photos = [photo(0, A), photo(1, null), photo(2, A), photo(3, B)]
  const file = photos.map((p) => ({ coords: p.coords, address: p.address, altitude: p.altitude }))

  it('all given photos get the point and are marked modified', () => {
    const changed = assignCoords(photos, file, [1, 3], A)
    expect(changed.map((p) => p.id)).toEqual([1, 3])
    for (const p of changed) {
      expect(p.coords).toEqual(A)
      expect(p.modified).toBe(true)
    }
    // The original list is not changed.
    expect(photos[1]!.coords).toBeNull()
  })

  it('photos already at the point are not changed', () => {
    expect(assignCoords(photos, file, [0, 2], A)).toEqual([])
  })

  it('moving a photo back to its file coordinates removes the mark', () => {
    const moved = [...photos]
    moved[3] = { ...photo(3, A), modified: true }
    const [back] = assignCoords(moved, file, [3], B)
    expect(back!.modified).toBe(false)
  })

  it('Del removes coordinates: modified if the file had them, saved like any change (§ 6.6)', () => {
    const changed = assignCoords(photos, file, [0, 1, 3], null)
    // Photo 1 had no coordinates: nothing to remove.
    expect(changed.map((p) => [p.id, p.coords, p.modified])).toEqual([
      [0, null, true],
      [3, null, true]
    ])
    expect(photosToSave(changed).map((p) => p.id)).toEqual([0, 3])
    // Placing a removed photo back at its file point removes the mark.
    expect(assignCoords(changed, file, [0], A)[0]!.modified).toBe(false)
    expect(validSetCoords({ ids: [0], coords: null })).toBe(true)
  })

  it('the address goes with the old coordinates; a found address is a change too (§§ 5.5, 6.2)', () => {
    const LVIV: Address = { country: 'Україна', countryCode: 'UA', state: 'Львівська область', city: 'Львів', location: 'площа Ринок, 1' }
    const withAddress = [{ ...photo(0, A), address: LVIV }, photo(1, A)]
    const fileMeta = withAddress.map((p) => ({ coords: p.coords, address: p.address, altitude: p.altitude }))
    // Moving drops the address.
    const [moved] = assignCoords(withAddress, fileMeta, [0], B)
    expect(moved).toMatchObject({ coords: B, address: null, modified: true })
    // Back at the file point, but without the file's address: still modified.
    const [back] = assignCoords([moved!, withAddress[1]!], fileMeta, [0], A)
    expect(back).toMatchObject({ coords: A, address: null, modified: true })
    // The same address found again: no longer modified.
    expect(assignAddress([back!, withAddress[1]!], fileMeta, [0], LVIV)[0]!.modified).toBe(false)
    // A photo that had none gets one: modified; the same one again changes nothing.
    const [got] = assignAddress(withAddress, fileMeta, [1], LVIV)
    expect(got).toMatchObject({ address: LVIV, modified: true })
    expect(assignAddress([withAddress[0]!, got!], fileMeta, [1], LVIV)).toEqual([])
  })

  it('the altitude goes with the old coordinates too; a found altitude is a change (§§ 5.6, 6.2)', () => {
    const high = [{ ...photo(0, A), altitude: 290 }, photo(1, A)]
    const fileMeta = high.map((p) => ({ coords: p.coords, address: p.address, altitude: p.altitude }))
    expect(assignCoords(high, fileMeta, [0], B)[0]).toMatchObject({ altitude: null, modified: true })
    const [got] = assignAltitude(high, fileMeta, [1], 290)
    expect(got).toMatchObject({ altitude: 290, modified: true })
    // The same altitude again (to a centimetre): nothing changes.
    expect(assignAltitude([high[0]!, got!], fileMeta, [0, 1], 290.001)).toEqual([])
  })

  it('drop in the strip works both ways (§ 4.5)', () => {
    // photos: 0 A, 1 none, 2 A, 3 B
    // Onto a photo with coordinates: the dragged ones get them.
    expect(dropOnPhoto(photos, [1], 3)).toEqual({ ids: [1], coords: B })
    expect(dropOnPhoto(photos, [0, 1], 3)).toEqual({ ids: [0, 1], coords: B })
    // Onto a photo without coordinates: it gets the common coordinates of the dragged ones.
    expect(dropOnPhoto(photos, [0], 1)).toEqual({ ids: [1], coords: A })
    expect(dropOnPhoto(photos, [0, 2], 1)).toEqual({ ids: [1], coords: A })
    // Different points, or a dragged photo without coordinates: nothing to give.
    expect(dropOnPhoto(photos, [0, 3], 1)).toBeNull()
    expect(dropOnPhoto([...photos, photo(4, null)], [4], 1)).toBeNull()
    // Onto itself: nothing.
    expect(dropOnPhoto(photos, [3], 3)).toBeNull()
  })

  it('Ctrl+V of a copied photo: coordinates, address and altitude go together (§ 4.10)', () => {
    const LVIV: Address = { country: 'Україна', countryCode: 'UA', state: '', city: 'Львів', location: '' }
    // 0: elsewhere with its own address and altitude; 1: none; 2: already at A with other data.
    const list = [
      { ...photo(0, B), address: { ...LVIV, city: 'Sydney' }, altitude: 50 },
      photo(1, null),
      { ...photo(2, A), altitude: 999 }
    ]
    const meta = list.map((p) => ({ coords: p.coords, address: p.address, altitude: p.altitude }))
    const changed = pastePhotoData(list, meta, [0, 1, 2], A, LVIV, 290)
    expect(changed.map((p) => [p.id, p.coords, p.address?.city, p.altitude, p.modified])).toEqual([
      [0, A, 'Львів', 290, true],
      [1, A, 'Львів', 290, true],
      [2, A, 'Львів', 290, true]
    ])
    // Copied without address and altitude: the pasted photos have none either.
    const bare = pastePhotoData(list, meta, [2], A, null, null)
    expect(bare.map((p) => [p.id, p.address, p.altitude])).toEqual([[2, null, null]])
    expect(validSetCoords({ ids: [0], coords: A, copied: { address: LVIV, altitude: 290 } })).toBe(true)
    expect(validSetCoords({ ids: [0], coords: A, copied: { address: { city: 1 }, altitude: 290 } })).toBe(false)
    expect(validSetCoords({ ids: [0], coords: null, copied: { address: null, altitude: null } })).toBe(false)
  })

  it('unknown ids and duplicates are ignored', () => {
    expect(assignCoords(photos, file, [1, 1, 99], B).map((p) => p.id)).toEqual([1])
  })

  it('coordinates are rounded and the longitude wrapped', () => {
    expect(normalizeCoords({ lat: 10.123456789, lon: 190 })).toEqual({ lat: 10.1234568, lon: -170 })
    expect(normalizeCoords({ lat: 0, lon: -200 })).toEqual({ lat: 0, lon: 160 })
    expect(normalizeCoords({ lat: 0, lon: 180 })).toEqual({ lat: 0, lon: 180 })
    expect(normalizeCoords({ lat: 0, lon: -180 })).toEqual({ lat: 0, lon: -180 })
  })

  it('a marker moves all photos at exactly its point', () => {
    expect(photosAt(photos, A)).toEqual([0, 2])
    expect(photosAt(photos, { lat: 49.84, lon: 24.0300001 })).toEqual([])
  })
})

describe('what is saved and counted', () => {
  const photos = [photo(0, A, true), photo(1, null), photo(2, B, true), photo(3, B)]

  it('"Save" takes all modified photos, "Save Selected" only the selected ones (§ 6.1)', () => {
    expect(photosToSave(photos).map((p) => p.id)).toEqual([0, 2])
    expect(photosToSave(photos, new Set([2, 3])).map((p) => p.id)).toEqual([2])
    expect(photosToSave(photos, new Set([1, 3]))).toEqual([])
  })

  it('status bar counter (§ 4.13)', () => {
    expect(photoCounts(photos)).toEqual({ total: 4, withCoords: 3, withoutCoords: 1, modified: 2 })
  })
})

describe('requests from the window are checked', () => {
  it('valid and invalid requests', () => {
    expect(validSetCoords({ ids: [0, 2], coords: A })).toBe(true)
    expect(validSetCoords({ ids: [-1], coords: A })).toBe(false)
    expect(validSetCoords({ ids: [1.5], coords: A })).toBe(false)
    expect(validSetCoords({ ids: [0], coords: { lat: 91, lon: 0 } })).toBe(false)
    expect(validSetCoords({ ids: [0], coords: { lat: NaN, lon: 0 } })).toBe(false)
    expect(validSetCoords({ ids: 'x', coords: A })).toBe(false)
    expect(validSetCoords(null)).toBe(false)
  })
})

describe('the shooting direction and the point of what was shot (tz.md, § 4.21)', () => {
  const withDir = (id: number, coords: LatLon | null, direction?: number, target?: LatLon): Photo => ({
    ...photo(id, coords),
    ...(direction !== undefined ? { direction } : {}),
    ...(target ? { target } : {})
  })
  const fileOf = (ps: Photo[]): FileMeta[] =>
    ps.map((p) => ({ coords: p.coords, address: null, altitude: null, ...(p.direction !== undefined ? { direction: p.direction } : {}), ...(p.target ? { target: p.target } : {}) }))

  it('Alt+drag gives the point to the photos with coordinates, each turned to it from its own place', () => {
    const west = destination(A, 270, 200)
    const tower = destination(A, 0, 800)
    const photos = [withDir(0, A), withDir(1, null), withDir(2, west, 90)]
    const changed = assignTarget(photos, fileOf(photos), [0, 1, 2], tower)
    expect(changed.map((p) => p.id)).toEqual([0, 2])
    expect(changed[0]!.direction).toBeCloseTo(0, 1)
    expect(changed[1]!.direction).toBeGreaterThan(10)
    expect(changed[1]!.direction).toBeLessThan(20)
    for (const p of changed) {
      expect(p.target).toEqual(normalizeCoords(tower))
      expect(p.modified).toBe(true)
    }
    // The same point again: nothing changes; a photo at the point itself is left out.
    expect(assignTarget(changed, fileOf(photos), [0], tower)).toEqual([])
    expect(assignTarget(photos, fileOf(photos), [0], A)).toEqual([])
  })

  it('a move keeps the aim by the rules of keepAim; Ctrl+Del removes it', () => {
    const tower = normalizeCoords(destination(A, 0, 800))
    const photos = [withDir(0, A, 45), withDir(1, A, 0, tower)]
    const file = fileOf(photos)
    // 0.0003° of latitude is about 33 m: the direction without a point goes, the one with it stays.
    const moved = assignCoords(photos, file, [0, 1], { lat: A.lat + 0.0003, lon: A.lon })
    expect('direction' in moved[0]!).toBe(false)
    expect(moved[1]!.target).toEqual(tower)
    expect(moved[1]!.direction).toBeCloseTo(0, 1)
    const gone = assignCoords(photos, file, [0, 1], null)
    expect(gone.some((p) => 'direction' in p || 'target' in p)).toBe(false)
  })

  it('a new point is a change; back to the one in the file — not', () => {
    const t1 = normalizeCoords(destination(A, 45, 300))
    const photos = [withDir(0, A, roundDirection(bearing(A, t1)), t1)]
    const file = fileOf(photos)
    const [turned] = assignTarget(photos, file, [0], destination(A, 100, 300))
    expect(turned!.modified).toBe(true)
    expect(assignTarget([turned!], file, [0], t1)[0]!.modified).toBe(false)
    expect(isModified({ coords: A, address: null, altitude: null, direction: 10 }, { coords: A, address: null, altitude: null, direction: 10, target: t1 })).toBe(true)
  })

  it('the request from the window is checked', () => {
    expect(validSetDirection({ ids: [0, 3], target: { lat: 1, lon: 2 } })).toBe(true)
    expect(validSetDirection({ ids: [0], target: { lat: Infinity, lon: 2 } })).toBe(false)
    expect(validSetDirection({ ids: [0], target: { lat: 91, lon: 2 } })).toBe(false)
    expect(validSetDirection({ ids: [-1], target: { lat: 1, lon: 2 } })).toBe(false)
    expect(validSetDirection({ ids: [0], direction: 5 })).toBe(false)
  })
})

describe('address and altitude after a move (tz.md, §§ 5.5, 5.6, 0.49.0)', () => {
  const addr: Address = { country: 'C', countryCode: 'CC', state: '', city: 'X', location: '' }
  const was = { ...photo(0, A), address: addr, altitude: 300 }

  it('moved: what it had is got again', () => {
    expect(refetchAfterMove(was, { ...was, coords: B, address: null, altitude: null })).toEqual({ address: true, altitude: true })
  })

  it('not moved, coordinates deleted, or nothing to get again: no', () => {
    expect(refetchAfterMove(was, { ...was, address: null })).toEqual({ address: false, altitude: false })
    expect(refetchAfterMove(was, { ...was, coords: null, address: null, altitude: null })).toEqual({ address: false, altitude: false })
    const bare = { ...photo(0, A), address: null, altitude: null }
    expect(refetchAfterMove(bare, { ...bare, coords: B })).toEqual({ address: false, altitude: false })
    // Undo brings the old point with its address back: nothing to get.
    expect(refetchAfterMove({ ...was, coords: B }, was)).toEqual({ address: false, altitude: false })
  })
})
