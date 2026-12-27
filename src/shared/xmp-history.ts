/**
 * The mark of GeoPhotos in the XMP edit history (tz.md, § 6.11 "XMP history mark"): on saving,
 * every XMP the program changes gets an `xmpMM:History` event "saved /metadata" by
 * "GeoPhotos <version>" at the local time with its offset; if the last event is already the
 * program's, it is updated instead of a new one added. An XMP sidecar the program creates also
 * gets `xmp:CreatorTool`; the XMP inside a file does not (there it names what made the image).
 */

/** One event of `xmpMM:History` as exiftool reads it with -struct (Action, When, SoftwareAgent…). */
export type HistoryEvent = Record<string, unknown>

/** The name the program writes as the software agent: "GeoPhotos 0.54.0". */
export function agentName(version: string): string {
  return `GeoPhotos ${version}`
}

const isOurs = (e: HistoryEvent | undefined): boolean =>
  typeof e?.SoftwareAgent === 'string' && /^GeoPhotos\b/.test(e.SoftwareAgent)

/** Local time with its offset, as exiftool writes XMP dates: "2026:12:04 10:15:30+02:00". */
export function historyWhen(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  const off = -d.getTimezoneOffset()
  const sign = off < 0 ? '-' : '+'
  const a = Math.abs(off)
  return (
    `${d.getFullYear()}:${p(d.getMonth() + 1)}:${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}` +
    `${sign}${p(Math.floor(a / 60))}:${p(a % 60)}`
  )
}

/**
 * A value in exiftool's serialized structure syntax: `{Field=value,…}`, lists `[a,b]`; the
 * characters with a meaning there are escaped with "|".
 */
export function serialize(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(serialize).join(',')}]`
  if (v && typeof v === 'object') {
    return `{${Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => `${k}=${serialize(x)}`)
      .join(',')}}`
  }
  return String(v ?? '').replace(/[|,=[\]{}]/g, '|$&')
}

/** The history the XMP has now: the `History` of an exiftool -struct record; none — empty. */
export function historyOf(rec: Record<string, unknown> | undefined): HistoryEvent[] {
  const h = rec?.History
  if (Array.isArray(h)) return h.filter((e): e is HistoryEvent => !!e && typeof e === 'object')
  return h && typeof h === 'object' ? [h as HistoryEvent] : []
}

/**
 * The exiftool arguments that put the mark into one XMP: a new event after the others, or, if the
 * last one is the program's, the list written again with that one replaced. `created` — a sidecar
 * the program creates now: it also gets the creator tool.
 */
export function historyArgs(existing: readonly HistoryEvent[], agent: string, when: string, created = false): string[] {
  const event = { Action: 'saved', Changed: '/metadata', SoftwareAgent: agent, When: when }
  const tool = created ? [`-XMP-xmp:CreatorTool=${agent}`] : []
  if (!isOurs(existing[existing.length - 1])) return [`-XMP-xmpMM:History+=${serialize(event)}`, ...tool]
  // The whole list in one value: "-History=" followed by "+=" would add to the old list.
  return [`-XMP-xmpMM:History=${serialize([...existing.slice(0, -1), event])}`, ...tool]
}
