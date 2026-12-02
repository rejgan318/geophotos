// Illustration 4 (docs/illustrations.md): fixing the place — the marker dragged, Ctrl+Z, the thumbnail
// dropped instead; the start of illustration 13.
import { join } from 'node:path'
import { WORK } from '../studio.mjs'
import { record as direction } from './direction.mjs'

export const name = 'marker-move'

export function record(out = join(WORK, `${name}.raw.mkv`)) {
  return direction(out, { onlyMove: true })
}

if (process.argv[1]?.endsWith('marker-move.mjs')) console.log(await record())
