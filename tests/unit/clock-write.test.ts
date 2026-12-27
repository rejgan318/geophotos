import { describe, expect, it } from 'vitest'
import { clockWritePlan, exifTime, shiftArg } from '@shared/clock-write'
import { wallDiff } from '@shared/clock'
import { validSetClock } from '@shared/ipc'
import { pickDate, pickSubSec } from '@shared/metadata'
import type { WriteInfo } from '@shared/write-plan'

const jpeg: WriteInfo = { path: 'C:/p/IMG_1.JPG', write: 'file', xmpCoords: false, sidecar: { path: 'C:/p/IMG_1.xmp', exists: false, coords: false } }
const raw: WriteInfo = { path: 'C:/p/IMG_2.CR2', write: 'xmp', xmpCoords: false, sidecar: { path: 'C:/p/IMG_2.xmp', exists: false, coords: false } }
const mov: WriteInfo = { path: 'C:/p/MVI_3.MOV', write: 'file', xmpCoords: false, sidecar: null, video: true }

describe('the clock by a photo (tz.md, § 3.9.9)', () => {
  it('the difference of two wall times, seconds', () => {
    expect(wallDiff('2010-10-11 15:35:36', '2010-10-11 16:35:36')).toBe(-3600)
    expect(wallDiff('2010-10-12 00:00:10', '2010-10-11 23:59:50')).toBe(20)
    expect(wallDiff('2010-10-12', '2010-10-11 23:59:50')).toBeNull()
  })

  it('a request: onto a track line (coords) or onto a photo (target, the drop of § 4.5)', () => {
    expect(validSetClock({ generation: 1, id: 2, seconds: 60, coords: { lat: 1, lon: 2 } })).toBe(true)
    expect(validSetClock({ generation: 1, id: 2, seconds: -3600, target: 5 })).toBe(true)
    expect(validSetClock({ generation: 1, id: 2, seconds: -3600, target: 5, drop: { ids: [2, 3], coords: { lat: 1, lon: 2 } } })).toBe(true)
    // Neither, or both, or a broken drop.
    expect(validSetClock({ generation: 1, id: 2, seconds: 60 })).toBe(false)
    expect(validSetClock({ generation: 1, id: 2, seconds: 60, coords: { lat: 1, lon: 2 }, target: 5 })).toBe(false)
    expect(validSetClock({ generation: 1, id: 2, seconds: 60, target: 5, drop: { ids: [], coords: { lat: 1, lon: 2 } } })).toBe(false)
    expect(validSetClock({ generation: 1, id: 2, seconds: 60, target: 5, drop: { ids: [-1], coords: { lat: 1, lon: 2 } } })).toBe(false)
    expect(validSetClock({ generation: 1, id: 2, seconds: 60, target: 5, drop: { ids: [1], coords: { lat: 91, lon: 2 } } })).toBe(false)
  })
})

describe('writing the clock corrections (tz.md, § 6.10)', () => {
  it('shifts as exiftool takes them', () => {
    expect(shiftArg('EXIF:ModifyDate', 3780)).toBe('-EXIF:ModifyDate+=1:03:00')
    expect(shiftArg('QuickTime:CreateDate', -95415)).toBe('-QuickTime:CreateDate-=26:30:15')
    expect(exifTime('2010-10-11 16:38:36')).toBe('2010:10:11 16:38:36')
  })

  it('a JPEG: EXIF set to the corrected time, other dates moved; an existing sidecar gets the time', () => {
    const plan = clockWritePlan({ ...jpeg, sidecar: { ...jpeg.sidecar!, exists: true } }, '2010-10-11 16:38:36', 3780)
    expect('steps' in plan && plan.steps.map((s) => [s.path, s.kind, s.create])).toEqual([
      ['C:/p/IMG_1.JPG', 'file', false],
      ['C:/p/IMG_1.xmp', 'sidecar', false]
    ])
    const [file, side] = 'steps' in plan ? plan.steps : []
    expect(file!.args).toContain('-EXIF:DateTimeOriginal=2010:10:11 16:38:36')
    expect(file!.args).toContain('-EXIF:CreateDate=2010:10:11 16:38:36')
    expect(file!.args).toContain('-EXIF:ModifyDate+=1:03:00')
    expect(file!.args).toContain('-XMP-exif:DateTimeOriginal+=1:03:00')
    expect(side!.args).toContain('-XMP-exif:DateTimeOriginal=2010:10:11 16:38:36')
  })

  it('RAW: only its sidecar, created if missing; with xmpOnly — no file is changed', () => {
    const r = clockWritePlan(raw, '2010-10-11 16:38:36', 3780)
    expect('steps' in r && r.steps.map((s) => [s.path, s.kind, s.create])).toEqual([['C:/p/IMG_2.xmp', 'sidecar', true]])
    const x = clockWritePlan(jpeg, '2010-10-11 16:38:36', 3780, { xmpOnly: true })
    expect('steps' in x && x.steps.map((s) => [s.path, s.kind, s.create])).toEqual([['C:/p/IMG_1.JPG.xmp', 'sidecar', true]])
  })

  it('a sidecar keeps the fraction of the second, the file has its own', () => {
    const r = clockWritePlan({ ...raw, subSec: '05' }, '2010-10-11 16:38:36', 3780)
    expect('steps' in r && r.steps[0]!.args).toContain('-XMP-exif:DateTimeOriginal=2010:10:11 16:38:36.05')
    const f = clockWritePlan({ ...jpeg, subSec: '05' }, '2010-10-11 16:38:36', 3780)
    expect('steps' in f && f.steps[0]!.args).toContain('-EXIF:DateTimeOriginal=2010:10:11 16:38:36')
  })

  it('the fraction is of the time that is read: the sidecar, the embedded XMP, EXIF', () => {
    const exif = { 'EXIF:DateTimeOriginal': '2010:10:11 15:35:36', 'EXIF:SubSecTimeOriginal': 63 }
    expect(pickSubSec(exif)).toBe('63')
    expect(pickSubSec({ ...exif, 'EXIF:SubSecTimeOriginal': '05' })).toBe('05')
    expect(pickSubSec({ ...exif, 'EXIF:SubSecTimeOriginal': '  ' })).toBeUndefined()
    expect(pickSubSec({ ...exif, 'XMP:DateTimeOriginal': '2010:10:11 15:35:36.615+02:00' })).toBe('615')
    expect(pickSubSec(exif, { 'XMP:DateTimeOriginal': '2010:10:11 16:35:36.89' })).toBe('89')
    // An XMP time without a fraction: EXIF's only if it is the same second.
    expect(pickSubSec(exif, { 'XMP:DateTimeOriginal': '2010:10:11 15:35:36' })).toBe('63')
    expect(pickSubSec(exif, { 'XMP:DateTimeOriginal': '2010:10:11 16:35:36' })).toBeUndefined()
  })

  it('a video: its QuickTime dates moved, keeping the file time; not written into — skipped', () => {
    const v = clockWritePlan(mov, '2010-10-11 16:38:36', -3600)
    const step = 'steps' in v ? v.steps[0]! : null
    expect(step?.args).toContain('-P')
    expect(step?.args).toContain('-QuickTime:CreateDate-=1:00:00')
    expect(clockWritePlan({ ...mov, write: 'xmp' }, '2010-10-11 16:38:36', 60)).toEqual({ skip: 'video' })
    expect(clockWritePlan(mov, '2010-10-11 16:38:36', 60, { xmpOnly: true })).toEqual({ skip: 'video' })
  })

  it('the MOV of an iPhone pair moves with its photo', () => {
    const plan = clockWritePlan(jpeg, '2010-10-11 16:38:36', 60, { live: mov })
    expect('steps' in plan && plan.steps.map((s) => s.path)).toEqual(['C:/p/IMG_1.JPG', 'C:/p/MVI_3.MOV'])
  })
})

describe('the shooting time is read as the coordinates (tz.md, § 4.2)', () => {
  const rec = { 'EXIF:DateTimeOriginal': '2010:10:11 15:35:36', 'XMP:DateTimeOriginal': '2010:10:11 15:35:37' }
  it('the sidecar, the embedded XMP, EXIF', () => {
    expect(pickDate(rec, 'a.jpg', undefined, { 'XMP:DateTimeOriginal': '2010:10:11 16:38:36.00+02:00' }).date).toBe('2010-10-11 16:38:36')
    expect(pickDate(rec, 'a.jpg').date).toBe('2010-10-11 15:35:37')
    expect(pickDate({ 'EXIF:DateTimeOriginal': '2010:10:11 15:35:36' }, 'a.jpg', undefined, {}).date).toBe('2010-10-11 15:35:36')
  })
})
