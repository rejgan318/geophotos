import { describe, expect, it } from 'vitest'
import { skipReason, containerDirectoryArg, countOutcomes, forbiddenArg, looksLikeMp4, motionCut, motionXmpArgs, outcomeOf } from '../../src/shared/utilities'

const dir = (...items: object[]): unknown[] => items.map((Item) => ({ Item }))

describe('motionCut', () => {
  it('the video is the last item of the Container directory', () => {
    const rec = { MotionPhoto: 1, ContainerDirectory: dir({ Mime: 'image/jpeg', Semantic: 'Primary' }, { Semantic: 'GainMap', Length: 500 }, { Semantic: 'MotionPhoto', Length: 2000 }) }
    expect(motionCut(10000, rec)).toEqual({
      ok: true,
      offset: 8000,
      length: 2000,
      tag: 'MotionPhotoVideo',
      keep: [{ Mime: 'image/jpeg', Semantic: 'Primary' }, { Semantic: 'GainMap', Length: 500 }]
    })
  })

  it('the video not last, or longer than the file — not cut', () => {
    expect(motionCut(10000, { ContainerDirectory: dir({ Semantic: 'Primary' }, { Semantic: 'MotionPhoto', Length: 2000 }, { Semantic: 'GainMap', Length: 5 }) })).toEqual({ ok: false, reason: 'layout' })
    expect(motionCut(1000, { ContainerDirectory: dir({ Semantic: 'Primary' }, { Semantic: 'MotionPhoto', Length: 2000 }) })).toEqual({ ok: false, reason: 'layout' })
    expect(motionCut(1000, { ContainerDirectory: dir({ Semantic: 'Primary' }, { Semantic: 'MotionPhoto' }) })).toEqual({ ok: false, reason: 'layout' })
  })

  it('MicroVideo: the offset from the end', () => {
    expect(motionCut(5000, { MicroVideo: 1, MicroVideoOffset: 1200 })).toEqual({ ok: true, offset: 3800, length: 1200, tag: 'EmbeddedVideo', keep: null })
  })

  it('Samsung trailer — not supported; nothing — no video', () => {
    expect(motionCut(5000, { EmbeddedVideoFile: '(Binary data)' })).toEqual({ ok: false, reason: 'unsupported' })
    expect(motionCut(5000, { MotionPhoto: 1 })).toEqual({ ok: false, reason: 'unsupported' })
    expect(motionCut(5000, {})).toEqual({ ok: false, reason: 'none' })
  })
})

describe('motion XMP', () => {
  it('the directory without the video, values escaped', () => {
    expect(containerDirectoryArg([{ Mime: 'image/jpeg', Semantic: 'Primary' }, { Semantic: 'GainMap', Length: 5, Label: 'a,b}' }])).toBe(
      '-XMP-GContainer:ContainerDirectory=[{Item={Mime=image/jpeg,Semantic=Primary}},{Item={Semantic=GainMap,Length=5,Label=a|,b|}}}]'
    )
  })

  it('only the main image left — the directory goes', () => {
    expect(motionXmpArgs([{ Semantic: 'Primary' }])).toContain('-XMP-GContainer:ContainerDirectory=')
    expect(motionXmpArgs(null)).toContain('-XMP-GCamera:MicroVideo=')
  })

  it('an MP4 starts with ftyp', () => {
    expect(looksLikeMp4(Buffer.from('\0\0\0\x18ftypmp42'))).toBe(true)
    expect(looksLikeMp4(Buffer.from('\xff\xd8\xff\xe1abcdefgh'))).toBe(false)
  })
})

describe('outcomeOf', () => {
  it('reads the summary of exiftool', () => {
    expect(outcomeOf('    1 image files updated\n', '', false).outcome).toBe('changed')
    expect(outcomeOf('    1 image files unchanged\n', '', false).outcome).toBe('unchanged')
    expect(outcomeOf('    0 image files updated\n    1 files weren\'t updated due to errors\n', 'Error: Not a valid JPG - x.jpg\n', false)).toEqual({ outcome: 'error', message: 'Error: Not a valid JPG - x.jpg' })
    expect(outcomeOf('---- IFD0 ----\nMake : X\n', 'Warning: odd\n', true).outcome).toBe('read')
    expect(outcomeOf('', 'Error: File not found - x.jpg\n', true).outcome).toBe('error')
  })

  it('counts', () => {
    expect(countOutcomes(['changed', 'changed', 'error', 'skipped'])).toEqual({ changed: 2, unchanged: 0, read: 0, skipped: 1, error: 1 })
  })
})

describe('forbiddenArg', () => {
  it('the -stay_open exchange cannot be broken from the settings', () => {
    expect(forbiddenArg(['-overwrite_original', '-all='])).toBeNull()
    expect(forbiddenArg(['-all=', '-execute'])).toBe('-execute')
    expect(forbiddenArg(['-EXECUTE5'])).toBe('-EXECUTE5')
    expect(forbiddenArg(['-@', 'args.txt'])).toBe('-@')
    expect(forbiddenArg(['-stay_open', 'False'])).toBe('-stay_open')
  })
})

describe('skipReason', () => {
  const photo = { raw: false, video: false, live: null }
  it('the built-in ones that change files leave RAW and video', () => {
    expect(skipReason({ builtin: 'removeAllExceptLocation' }, { ...photo, raw: true })).toBe('raw')
    expect(skipReason({ builtin: 'removeAllExceptLocation' }, { ...photo, video: true })).toBe('video')
    expect(skipReason({ builtin: 'removeAllExceptLocation' }, photo)).toBeNull()
  })
  it('Remove All takes an iPhone pair too; Remove Motion takes only a video inside', () => {
    expect(skipReason({ builtin: 'removeAllExceptLocation' }, { ...photo, live: 'pair' })).toBeNull()
    expect(skipReason({ builtin: 'removeAllExceptLocation' }, { ...photo, live: 'embedded' })).toBeNull()
    expect(skipReason({ builtin: 'removeMotionVideo' }, photo)).toBe('noVideo')
    expect(skipReason({ builtin: 'removeMotionVideo' }, { ...photo, live: 'pair' })).toBe('noVideo')
    expect(skipReason({ builtin: 'removeMotionVideo' }, { ...photo, live: 'embedded' })).toBeNull()
  })
  it('Show All and own utilities take everything', () => {
    expect(skipReason({ builtin: 'showAllMetadata' }, { ...photo, raw: true, video: true })).toBeNull()
    expect(skipReason({ user: 0 }, { ...photo, raw: true })).toBeNull()
  })
})
