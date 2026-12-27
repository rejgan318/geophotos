/** The block Samsung phones put after the picture: two records and their directory (SEFH … SEFT). */
export function samsungTrailer(): Buffer {
  const record = (type: number, name: string, value: string): Buffer => {
    const b = Buffer.alloc(8)
    b.writeUInt16LE(type, 2)
    b.writeUInt32LE(name.length, 4)
    return Buffer.concat([b, Buffer.from(name + value)])
  }
  const records = [record(0xa01, 'Image_UTC_Data', '1494949032000'), record(0x8e0, 'Panorama_Shot_Info', '000000000000')]
  const head = Buffer.alloc(12)
  head.write('SEFH')
  head.writeUInt32LE(106, 4)
  head.writeUInt32LE(records.length, 8)
  let back = records.reduce((sum, r) => sum + r.length, 0)
  const entries = records.map((r) => {
    const e = Buffer.alloc(12)
    e.writeUInt16LE(r.readUInt16LE(2), 2)
    e.writeUInt32LE(back, 4)
    e.writeUInt32LE(r.length, 8)
    back -= r.length
    return e
  })
  const directory = Buffer.concat([head, ...entries])
  const end = Buffer.alloc(8)
  end.writeUInt32LE(directory.length, 0)
  end.write('SEFT', 4)
  return Buffer.concat([...records, directory, end])
}
