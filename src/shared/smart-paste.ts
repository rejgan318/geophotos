import { parseCoords } from './coords-parse'
import type { LatLon } from './photo'

/**
 * Smart paste (tz.md, § 4.12.1, 0.48.0): coordinates from what people copy — map links, a
 * Wikipedia coordinate line, a piece of GPX, a full Plus Code — and a plain pair (§ 4.12).
 * No guessing: what can be read two ways is not taken.
 */

/** Longer text is not parsed (a copied page, not coordinates). */
export const PASTE_MAX_LENGTH = 2000

const N = String.raw`([-+]?\d{1,3}(?:\.\d+)?)`
const SEP = String.raw`(?:,|%2C)\s*(?:\+|%20)?`

/**
 * Map links and GPX, in order: the first that matches wins (a marked place before the view
 * centre of the same link). Kept in the code (author's decision 2026-12-01): a changed link
 * format is fixed by a new version.
 */
const PATTERNS: { name: string; re: RegExp; order: 'latlon' | 'lonlat' }[] = [
  // Google: the place pin of a link (`!3d<lat>!4d<lon>`), then the view (`@lat,lon`), then a query.
  { name: 'google-pin', re: new RegExp(String.raw`!3d${N}!4d${N}`, 'i'), order: 'latlon' },
  { name: 'google-view', re: new RegExp(String.raw`google\.[a-z.]+/maps\S*?@${N},${N}`, 'i'), order: 'latlon' },
  {
    name: 'google-query',
    re: new RegExp(String.raw`(?:google\.[a-z.]+/maps|maps\.google\.[a-z.]+)\S*?[?&](?:q|query|ll|center|destination|daddr)=(?:loc:)?${N}${SEP}${N}`, 'i'),
    order: 'latlon'
  },
  // OpenStreetMap: the marker (`mlat`, `mlon`), then the view (`#map=zoom/lat/lon`).
  { name: 'osm-marker', re: new RegExp(String.raw`openstreetmap\.org\S*?[?&]mlat=${N}&(?:amp;)?mlon=${N}`, 'i'), order: 'latlon' },
  { name: 'osm-view', re: new RegExp(String.raw`openstreetmap\.org\S*?#map=\d+/${N}/${N}`, 'i'), order: 'latlon' },
  // Yandex writes longitude first: the point (`pt`, `whatshere[point]`), then the view (`ll`).
  { name: 'yandex-point', re: new RegExp(String.raw`yandex\.[a-z.]+/maps\S*?[?&]pt=${N}${SEP}${N}`, 'i'), order: 'lonlat' },
  {
    name: 'yandex-whatshere',
    re: new RegExp(String.raw`yandex\.[a-z.]+/maps\S*?whatshere(?:%5B|\[)point(?:%5D|\])=${N}${SEP}${N}`, 'i'),
    order: 'lonlat'
  },
  { name: 'yandex-view', re: new RegExp(String.raw`yandex\.[a-z.]+/maps\S*?[?&]ll=${N}${SEP}${N}`, 'i'), order: 'lonlat' },
  { name: 'apple', re: new RegExp(String.raw`maps\.apple\.com\S*?[?&](?:coordinate|ll|q|sll|center)=${N}${SEP}${N}`, 'i'), order: 'latlon' },
  { name: 'bing', re: new RegExp(String.raw`bing\.com/maps\S*?[?&]cp=${N}(?:~|%7E)${N}`, 'i'), order: 'latlon' },
  { name: 'geo', re: new RegExp(String.raw`\bgeo:${N},${N}`, 'i'), order: 'latlon' },
  // GPX: `lat="…" lon="…"` anywhere in the text (a whole <trkpt> line, several lines — the first point).
  { name: 'gpx', re: new RegExp(String.raw`\blat\s*=\s*["']?${N}["']?[^<>]*?\blon\s*=\s*["']?${N}`, 'i'), order: 'latlon' },
  { name: 'gpx-lon-first', re: new RegExp(String.raw`\blon\s*=\s*["']?${N}["']?[^<>]*?\blat\s*=\s*["']?${N}`, 'i'), order: 'lonlat' }
]

/**
 * Languages of the program (§ 2.3): their words for the hemispheres in a Wikipedia line.
 * A new language of the program gets its words here too (the FAQ promises every language).
 */
export type PasteLanguage = 'en' | 'ru' | 'uk'

// A word starts after a non-letter and ends with its dot or before a non-letter.
const word = (body: string): RegExp => new RegExp(String.raw`(?<!\p{L})(?:${body})(?:\.|(?!\p{L}))`, 'giu')
const HEMISPHERES: Record<PasteLanguage, [RegExp, string][]> = {
  en: [
    [word('north'), 'N'],
    [word('south'), 'S'],
    [word('east'), 'E'],
    [word('west'), 'W']
  ],
  ru: [
    [word(String.raw`с\.?\s?ш`), 'N'],
    [word(String.raw`ю\.?\s?ш`), 'S'],
    [word(String.raw`в\.?\s?д`), 'E'],
    [word(String.raw`з\.?\s?д`), 'W']
  ],
  uk: [
    [word(String.raw`(?:пн|півн)\.?\s?ш`), 'N'],
    [word(String.raw`(?:пд|півд)\.?\s?ш`), 'S'],
    [word(String.raw`сх\.?\s?д`), 'E'],
    [word(String.raw`зх\.?\s?д`), 'W']
  ]
}

/**
 * Coordinates from the clipboard text, or null. `language` — of the program: its Wikipedia
 * words are tried first, then those of the other languages.
 */
export function parsePaste(text: string, language: string): LatLon | null {
  if (text.length > PASTE_MAX_LENGTH) return null
  const s = text.trim()
  if (!s) return null
  return byPattern(s) ?? geoHack(s) ?? plusCode(s) ?? parseCoords(s) ?? wikipedia(s, language)
}

/**
 * A GeoHack link (Wikipedia's link to map services): `params=40_41_21_N_74_02_40_W_type:…`,
 * `params=40.689_N_74.044_W`, `params=40.689;-74.044`.
 */
function geoHack(s: string): LatLon | null {
  const m = /geohack\S*?[?&]params=([^&\s#]+)/i.exec(s)
  if (!m) return null
  const parts = decodeURIComponent(m[1]!).split('_')
  // The coordinates end at the second hemisphere letter (or are one `lat;lon` part); the rest are attributes.
  const letters = parts.flatMap((p, i) => (/^[NSEW]$/i.test(p) ? [i] : []))
  const coords = letters.length >= 2 ? parts.slice(0, letters[1]! + 1) : parts.slice(0, 1)
  return parseCoords(coords.join(' '))
}

function byPattern(s: string): LatLon | null {
  for (const p of PATTERNS) {
    const m = p.re.exec(s)
    if (!m) continue
    const [a, b] = [Number(m[1]), Number(m[2])]
    const c = p.order === 'latlon' ? { lat: a, lon: b } : { lat: b, lon: a }
    if (valid(c)) return c
  }
  return null
}

function valid(c: LatLon): boolean {
  return Number.isFinite(c.lat) && Number.isFinite(c.lon) && Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180
}

const OLC = '23456789CFGHJMPQRVWX'

/**
 * A full Plus Code (Open Location Code: `8FW4V75V+8Q`, also in a plus.codes link): the centre
 * of its area. The text starts with the code (Google Maps adds nothing before it).
 */
function plusCode(s: string): LatLon | null {
  const m = new RegExp(String.raw`^(?:\S*plus\.codes/)?([${OLC}]{8})\+([${OLC}]{2,7})?(?![0-9a-z])`, 'i').exec(s)
  if (!m || !m[2]) return null
  return decodePlusCode(m[1]! + m[2])
}

/** Decodes the digits of a full code (without `+`) to the centre of its area (open-location-code spec). */
export function decodePlusCode(digits: string): LatLon | null {
  const d = [...digits.toUpperCase()].map((ch) => OLC.indexOf(ch))
  if (d.length < 10 || d.some((i) => i < 0)) return null
  let lat = 0
  let lon = 0
  let place = 20
  let latRes = 20
  let lonRes = 20
  for (let i = 0; i < 10; i += 2) {
    lat += d[i]! * place
    lon += d[i + 1]! * place
    latRes = lonRes = place
    place /= 20
  }
  // Past ten digits each digit is a cell of a 4 × 5 grid.
  for (const i of d.slice(10)) {
    latRes /= 5
    lonRes /= 4
    lat += Math.floor(i / 4) * latRes
    lon += (i % 4) * lonRes
  }
  const c = { lat: Math.min(lat - 90 + latRes / 2, 90), lon: lon - 180 + lonRes / 2 }
  return lat < 180 && lon < 360 ? c : null
}

/**
 * A Wikipedia coordinate line: one or more records of the same point split by `/` (`49°50′N
 * 24°02′E / 49.833°N 24.033°E / 49.833; 24.033`), the hemispheres in words of a language.
 * Records that read as coordinates must all agree; the most precise one is taken.
 */
function wikipedia(s: string, language: string): LatLon | null {
  const order = (['en', 'ru', 'uk'] as const).slice().sort((a, b) => Number(b === language) - Number(a === language))
  for (const lang of order) {
    const c = agreeing(s, HEMISPHERES[lang])
    if (c) return c
  }
  return null
}

function agreeing(s: string, words: [RegExp, string][]): LatLon | null {
  const found: { c: LatLon; res: number }[] = []
  for (const raw of s.split(/[/|\n·•]/)) {
    let seg = raw.replace(/\([^)]*\)/g, ' ')
    for (const [re, letter] of words) seg = seg.replace(re, ` ${letter} `)
    // With degree marks, other words around (a label, the links `H G Я O` after a Russian record)
    // are dropped; only the hemisphere letters stay.
    if (/[°º˚]/.test(seg)) seg = seg.replace(/\p{L}+\s*:?/gu, (w) => (/^[NSEWСЮВЗ]$/iu.test(w.trim()) ? ` ${w} ` : ' '))
    const c = parseCoords(seg)
    if (c) found.push({ c, res: resolution(seg) })
  }
  if (!found.length) return null
  const best = found.reduce((a, b) => (b.res < a.res ? b : a))
  for (const f of found) {
    const tol = Math.max(f.res, best.res) + 1e-9
    if (Math.abs(f.c.lat - best.c.lat) > tol || Math.abs(f.c.lon - best.c.lon) > tol) return null
  }
  return best.c
}

/** Degrees of the last written digit: by the smallest unit (degrees, minutes, seconds) and its decimals. */
function resolution(seg: string): number {
  const unit = /["″”]|''/.test(seg) ? 1 / 3600 : /['′’]/.test(seg) ? 1 / 60 : 1
  const decimals = Math.max(0, ...[...seg.matchAll(/\d[.,](\d+)/g)].map((m) => m[1]!.length))
  return unit / 10 ** decimals
}

/**
 * A link to a Wikipedia article (also to its map, `…#/maplink/0`): the coordinates of the
 * article are asked from Wikipedia by its title (tz.md, § 4.12.1). The request URL, or null.
 */
export function wikipediaRequest(text: string): string | null {
  if (text.length > PASTE_MAX_LENGTH) return null
  const m = /^\s*https?:\/\/([a-z][a-z-]{1,20})\.(?:m\.)?wikipedia\.org\/wiki\/([^#?\s]+)/i.exec(text)
  if (!m) return null
  let title: string
  try {
    title = decodeURIComponent(m[2]!)
  } catch {
    return null
  }
  const q = new URLSearchParams({ action: 'query', prop: 'coordinates', titles: title.replace(/_/g, ' '), redirects: '1', format: 'json', formatversion: '2' })
  return `https://${m[1]!.toLowerCase()}.wikipedia.org/w/api.php?${q}`
}

/** The primary coordinates of the article from the answer of the Wikipedia API, or null. */
export function wikipediaCoords(answer: unknown): LatLon | null {
  const pages = (answer as { query?: { pages?: { coordinates?: { lat?: unknown; lon?: unknown; primary?: unknown }[] }[] } })?.query?.pages
  const list = Array.isArray(pages) && Array.isArray(pages[0]?.coordinates) ? pages[0]!.coordinates! : []
  const c = list.find((x) => x?.primary !== undefined) ?? list[0]
  if (!c || typeof c.lat !== 'number' || typeof c.lon !== 'number') return null
  const r = { lat: c.lat, lon: c.lon }
  return valid(r) ? r : null
}
