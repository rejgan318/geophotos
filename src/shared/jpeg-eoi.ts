/** exiftool's refusal to write into a JPEG without the end-of-image marker. */
export const NO_EOI = 'JPEG EOI marker not found'

/**
 * A Samsung JPEG without the end-of-image marker (tz.md, § 6.3; seen in a panorama of a Galaxy
 * S8+): the picture is followed at once by Samsung's own block, and exiftool refuses to write into
 * such a file. Returns where the marker (FF D9) belongs — before that block; null — the file is not
 * one of these: a truncated file has no whole Samsung block at its end and is not repaired.
 *
 * The block: records, then `SEFH`, version, count, 12 bytes per record (type, distance back from
 * `SEFH`, size), the length of this directory and `SEFT` at the very end.
 */
export function missingEoiAt(d: Uint8Array): number | null {
  const v = new DataView(d.buffer, d.byteOffset, d.byteLength)
  const n = d.length
  const text = (at: number): string => String.fromCharCode(...d.subarray(at, at + 4))
  if (n < 64 || v.getUint16(0) !== 0xffd8 || text(n - 4) !== 'SEFT') return null
  const length = v.getUint32(n - 8, true)
  const head = n - 8 - length
  if (length < 24 || head < 4 || text(head) !== 'SEFH') return null
  const count = v.getUint32(head + 8, true)
  if (length !== 12 + 12 * count) return null
  // The records stand one after another up to the directory: every byte of the block is known.
  const records: { at: number; end: number }[] = []
  for (let i = 0; i < count; i++) {
    const e = head + 12 + 12 * i
    const at = head - v.getUint32(e + 4, true)
    const end = at + v.getUint32(e + 8, true)
    if (at < 4 || end <= at || end > head || v.getUint16(at + 2, true) !== v.getUint16(e + 2, true)) return null
    records.push({ at, end })
  }
  records.sort((a, b) => a.at - b.at)
  for (let i = 0; i < records.length; i++) if (records[i]!.end !== (records[i + 1]?.at ?? head)) return null
  const start = records[0]!.at
  // The headers of the JPEG are whole, and its picture data runs up to the block with no end marker.
  let p = 2
  for (;;) {
    if (p + 4 > start || d[p] !== 0xff) return null
    const marker = d[p + 1]
    p += 2 + v.getUint16(p + 2)
    if (marker === 0xda) break
  }
  if (p >= start) return null
  for (let i = p; i < start - 1; i++) if (d[i] === 0xff && d[i + 1] === 0xd9) return null
  return start
}
