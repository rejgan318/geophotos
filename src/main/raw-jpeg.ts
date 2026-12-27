import { clockWritePlan, type ClockPlan } from '@shared/clock-write'
import { isModified } from '@shared/edits'
import { baseNameOf, extensionOf, formatOf } from '@shared/formats'
import type { FileMeta, Photo } from '@shared/photo'
import { displayName, parentOf } from '@shared/project'
import { distance } from '@shared/track'
import type { PhotoSource } from './folder'

/**
 * RAW+JPEG pairs (tz.md, § 3.4): a RAW and a JPEG or HEIC of one name from one folder are one item
 * of the strip when both are in the project. The files are read one by one as before; here their
 * items are joined, and taken apart again when something is about one of the files. The item goes
 * by the RAW (`photo.path`); its source carries the other file (`pair`).
 */

/** A photo with what main keeps about it: the unit the strip is rebuilt of. */
export interface Entry {
  photo: Photo
  source: PhotoSource
  fileMeta: FileMeta
}

const PARTNERS = ['jpg', 'jpeg', 'jpe', 'heic', 'heif', 'hif']

/** What the files of a photo hold, as just read (tz.md, § 4.3). */
export function fileMetaOf(photo: Photo): FileMeta {
  return {
    coords: photo.coords,
    address: photo.address,
    altitude: photo.altitude,
    ...(photo.direction !== undefined ? { direction: photo.direction } : {}),
    ...(photo.target !== undefined ? { target: photo.target } : {})
  }
}

/** The files of an item: its own and, of a pair, the JPEG. */
export function pathsOf(e: Pick<Entry, 'photo' | 'source'>): string[] {
  return [e.photo.path, ...(e.source.pair ? [e.source.pair.source.path] : [])]
}

/** Each file of an item with how it was read: what is written and run goes to each (§§ 3.4, 6). */
export function filesOfItem(photo: Photo, source: PhotoSource): { photo: Photo; source: PhotoSource }[] {
  const { pair, ...own } = source
  return pair ? [{ photo: pair.raw, source: own }, { photo: pair.jpeg, source: pair.source }] : [{ photo, source }]
}

/** The corrected time of a photo into its files (§ 6.10): both of a RAW+JPEG pair get the same (§ 3.4). */
export function clockPlanOf(e: Entry, seconds: number, xmpOnly: boolean): ClockPlan {
  const plans = filesOfItem(e.photo, e.source).map(({ source }) =>
    clockWritePlan(source, e.photo.date!, seconds, { xmpOnly, live: source.live?.kind === 'pair' ? source.live.video : null })
  )
  const steps = plans.flatMap((p) => ('steps' in p ? p.steps : []))
  return steps.length ? { steps } : { skip: 'video' }
}

/** The file that is shown and opened: the JPEG of a pair (§ 3.4). */
export function shownSource(source: PhotoSource): PhotoSource {
  return source.pair?.source ?? source
}

/** The name on the strip (§§ 3.2, 3.4): the path from the opened folder, "IMG_0001.CR2 + JPG" for a pair. */
export function itemName(folder: string | null, e: Pick<Entry, 'photo' | 'source'>): string {
  const name = displayName(folder, e.photo.path)
  return e.source.pair ? pairName(name, e.source.pair.source.path) : name
}

const pairName = (raw: string, jpeg: string): string => `${raw} + ${extensionOf(jpeg).toUpperCase()}`

type Meta = FileMeta & Pick<Photo, 'coordSource'>

/**
 * What a pair holds (§ 3.4): the RAW's by § 3.7, and what it lacks — from the JPEG. The address,
 * the altitude and the direction belong to a point: the JPEG's are taken only for the same one.
 */
export function pairMeta(raw: Meta, jpeg: Meta): Meta {
  const pick = (a: Meta, b: Meta | null): Meta => {
    const aim = a.direction !== undefined ? a : b
    return {
      coords: a.coords,
      coordSource: a.coordSource,
      address: a.address ?? b?.address ?? null,
      altitude: a.altitude ?? b?.altitude ?? null,
      ...(aim?.direction !== undefined ? { direction: aim.direction } : {}),
      ...(aim?.target !== undefined ? { target: aim.target } : {})
    }
  }
  if (!raw.coords) return jpeg.coords ? pick(jpeg, raw) : pick(raw, jpeg)
  const same = !!jpeg.coords && distance(raw.coords, jpeg.coords) < 1
  return pick(raw, same ? jpeg : null)
}

function withMeta(photo: Photo, meta: FileMeta): Photo {
  const { direction: _d, target: _t, ...rest } = photo
  return { ...rest, ...meta }
}

/** The photo with what its files hold, without unsaved changes. */
const asRead = (e: Entry): Photo => ({ ...withMeta(e.photo, e.fileMeta), modified: false })

function join(raw: Entry, jpeg: Entry): Entry {
  const r = asRead(raw)
  const j = asRead(jpeg)
  const time = r.dateSource !== 'shot' && j.dateSource === 'shot' ? j : r
  const { offset: _o, clock: _c, live: _l, error: _e, ...base } = r
  const live = r.live ?? j.live
  const error = r.error ?? j.error
  const camera = r.camera ?? j.camera
  const fov = r.fov ?? j.fov
  const read: Photo = {
    ...withMeta(base, pairMeta(r, j)),
    name: pairName(r.name, j.path),
    date: time.date,
    dateSource: time.dateSource,
    ...(time.offset !== undefined ? { offset: time.offset } : {}),
    ...(time.clock !== undefined ? { clock: time.clock } : {}),
    ...(r.size !== undefined || j.size !== undefined ? { size: (r.size ?? 0) + (j.size ?? 0) } : {}),
    ...(camera !== undefined ? { camera } : {}),
    ...(fov !== undefined ? { fov } : {}),
    ...(live ? { live } : {}),
    ...(error !== undefined ? { error } : {})
  }
  const fileMeta = fileMetaOf(read)
  // Unsaved changes of the one that was on the strip already are kept.
  const edited = raw.photo.modified ? raw.photo : jpeg.photo.modified ? jpeg.photo : null
  const photo = edited ? withMeta(read, fileMetaOf(edited)) : read
  return {
    photo: { ...photo, modified: isModified(photo, fileMeta) },
    source: { ...raw.source, pair: { raw: r, jpeg: j, source: jpeg.source } },
    fileMeta
  }
}

/** The items of the files of a pair, as each was read; unsaved changes stay with the RAW. */
export function splitPair(e: Entry): Entry[] {
  const { pair, ...source } = e.source
  if (!pair) return [e]
  const rawMeta = fileMetaOf(pair.raw)
  const raw = e.photo.modified ? withMeta(pair.raw, fileMetaOf(e.photo)) : pair.raw
  return [
    { photo: { ...raw, modified: isModified(raw, rawMeta) }, source, fileMeta: rawMeta },
    { photo: pair.jpeg, source: pair.source, fileMeta: fileMetaOf(pair.jpeg) }
  ]
}

/**
 * Joins the pairs among the items (§ 3.4). Of several RAW files of a name the one that owns the
 * XMP of the name comes first (not a DNG), of several pictures — the JPEG; the rest stay by
 * themselves. An item of a file that is in a pair already goes.
 */
export function joinPairs(entries: readonly Entry[]): Entry[] {
  const paired = new Set(entries.flatMap((e) => (e.source.pair ? pathsOf(e) : [])).map((p) => p.toLowerCase()))
  const items = entries.filter((e) => e.source.pair || !paired.has(e.photo.path.toLowerCase()))
  const groups = new Map<string, { raws: Entry[]; pictures: Entry[] }>()
  for (const e of items) {
    if (e.source.pair || e.photo.track) continue
    const format = formatOf(e.photo.path)
    const picture = PARTNERS.indexOf(extensionOf(e.photo.path)) >= 0
    if (!format || format.video || (!format.raw && !picture)) continue
    const file = e.photo.path.split(/[\\/]/).at(-1)!
    const key = `${parentOf(e.photo.path)}|${baseNameOf(file)}`.toLowerCase()
    const group = groups.get(key) ?? { raws: [], pictures: [] }
    ;(format.raw ? group.raws : group.pictures).push(e)
    groups.set(key, group)
  }
  const pairs = new Map<Entry, Entry>()
  const gone = new Set<Entry>()
  for (const { raws, pictures } of groups.values()) {
    if (!raws.length || !pictures.length) continue
    const raw = [...raws].sort((a, b) => Number(a.source.write === 'file') - Number(b.source.write === 'file'))[0]!
    const order = (e: Entry): number => PARTNERS.indexOf(extensionOf(e.photo.path))
    const jpeg = [...pictures].sort((a, b) => order(a) - order(b))[0]!
    pairs.set(raw, join(raw, jpeg))
    gone.add(jpeg)
  }
  return items.filter((e) => !gone.has(e)).map((e) => pairs.get(e) ?? e)
}
