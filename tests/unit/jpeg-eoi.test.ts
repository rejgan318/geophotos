import { describe, expect, it } from 'vitest'
import { missingEoiAt } from '@shared/jpeg-eoi'
import { samsungTrailer } from './samsung-trailer'

// SOI, one quantization segment, SOS, then the picture data.
const open = Buffer.from([0xff, 0xd8, 0xff, 0xdb, 0, 4, 1, 1, 0xff, 0xda, 0, 4, 1, 1, 0x12, 0xff, 0, 0x34, 0xff, 0xd0, 0x56, 0x78])
const eoi = Buffer.from([0xff, 0xd9])

describe('a Samsung JPEG without the end-of-image marker (tz.md, § 6.3)', () => {
  it('the marker belongs right before the Samsung block', () => {
    expect(missingEoiAt(Buffer.concat([open, samsungTrailer()]))).toBe(open.length)
  })

  it('a whole file is left alone', () => {
    expect(missingEoiAt(Buffer.concat([open, eoi, samsungTrailer()]))).toBeNull()
    expect(missingEoiAt(Buffer.concat([open, eoi]))).toBeNull()
  })

  it('a truncated file is not repaired: no block, or only a part of it', () => {
    expect(missingEoiAt(open)).toBeNull()
    const whole = Buffer.concat([open, samsungTrailer()])
    for (let n = 0; n < whole.length; n++) expect(missingEoiAt(whole.subarray(0, n))).toBeNull()
  })

  it('a block that does not add up is not trusted', () => {
    const t = samsungTrailer()
    const at = t.indexOf('SEFH')
    for (const offset of [at + 8, at + 16, at + 20, t.length - 8]) {
      const bad = Buffer.from(t)
      bad.writeUInt32LE(bad.readUInt32LE(offset) + 1, offset)
      expect(missingEoiAt(Buffer.concat([open, bad]))).toBeNull()
    }
  })

  it('broken headers before the picture are not repaired', () => {
    const bad = Buffer.from(open)
    bad[8] = 0
    expect(missingEoiAt(Buffer.concat([bad, samsungTrailer()]))).toBeNull()
  })
})
