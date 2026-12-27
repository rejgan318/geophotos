import { describe, expect, it } from 'vitest'
import { decodePlusCode, parsePaste, PASTE_MAX_LENGTH, wikipediaCoords, wikipediaRequest } from '@shared/smart-paste'

const near = (text: string, lat: number, lon: number, lang = 'en', digits = 4): void => {
  const c = parsePaste(text, lang)
  expect(c, text).not.toBeNull()
  expect(c!.lat, text).toBeCloseTo(lat, digits)
  expect(c!.lon, text).toBeCloseTo(lon, digits)
}

describe('smart paste: map links (tz.md, § 4.12.1)', () => {
  it('Google: the place pin before the view, the view alone, a query', () => {
    near(
      'https://www.google.com/maps/place/Some+Place/@12.3456789,65.4300000,17z/data=!3m1!4b1!4m6!3m5!1s0x1234567890abcdef:0xfedcba0987654321!8m2!3d12.3456789!4d65.4321098',
      12.3456789,
      65.4321098,
      'en',
      6
    )
    near('https://www.google.com/maps/@-33.8567844,151.213108,17z', -33.8567844, 151.213108)
    near('https://maps.google.com/?q=12.3457,65.4321', 12.3457, 65.4321)
    near('https://www.google.com/maps/search/?api=1&query=12.3457%2C65.4321', 12.3457, 65.4321)
  })

  it('OpenStreetMap: the marker before the view', () => {
    near('https://www.openstreetmap.org/?mlat=12.3457&mlon=65.4321#map=17/12.30000/65.40000', 12.3457, 65.4321)
    near('https://www.openstreetmap.org/#map=17/-33.85678/151.21311', -33.85678, 151.21311)
  })

  it('Yandex: longitude first; the point before the view', () => {
    near('https://yandex.ru/maps/?ll=65.432100%2C12.345700&z=17', 12.3457, 65.4321)
    near('https://yandex.com/maps/?ll=65.4%2C12.3&pt=65.4321,12.3457&z=17', 12.3457, 65.4321)
    near('https://yandex.ru/maps/?whatshere%5Bpoint%5D=65.4321%2C12.3457&whatshere%5Bzoom%5D=17', 12.3457, 65.4321)
  })

  it('Apple, Bing, geo:', () => {
    near('https://maps.apple.com/?ll=12.3457,65.4321&q=Pin', 12.3457, 65.4321)
    near('https://maps.apple.com/place?coordinate=12.3457,65.4321', 12.3457, 65.4321)
    near('https://www.bing.com/maps?cp=12.3457~65.4321&lvl=17', 12.3457, 65.4321)
    near('geo:-33.8568,151.2153?z=17', -33.8568, 151.2153)
  })

  it('a link with coordinates out of range is not taken', () => {
    expect(parsePaste('https://www.google.com/maps/@148.85,2.29,17z', 'en')).toBeNull()
  })
})

describe('smart paste: GPX', () => {
  it('a point line, attributes only, single quotes, longitude first', () => {
    near('<trkpt lat="12.3457" lon="65.4321"><ele>35</ele><time>2026-01-01T10:00:00Z</time></trkpt>', 12.3457, 65.4321)
    near('lat="-33.8568" lon="151.2153"', -33.8568, 151.2153)
    near("lat = '12.3457'  lon = '65.4321'", 12.3457, 65.4321)
    near('<wpt lon="65.4321" lat="12.3457"><name>A</name></wpt>', 12.3457, 65.4321)
  })

  it('several points: the first', () => {
    near('<trkpt lat="12.3457" lon="65.4321"></trkpt>\n<trkpt lat="12.4" lon="65.5"></trkpt>', 12.3457, 65.4321)
  })

  it('KML and a bare triple are not taken: the order cannot be known (author\'s decision 2026-12-01)', () => {
    expect(parsePaste('<coordinates>65.4321,12.3457,0</coordinates>', 'en')).toBeNull()
    expect(parsePaste('65.4321,12.3457,0', 'en')).toBeNull()
  })
})

describe('smart paste: Plus Code', () => {
  it('decodes a full code to the centre of its area (open-location-code examples)', () => {
    const c = decodePlusCode('8FVC222222')!
    expect(c.lat).toBeCloseTo(47.0000625, 7)
    expect(c.lon).toBeCloseTo(8.0000625, 7)
    const d = decodePlusCode('8FVC2222223')!
    expect(d.lat).toBeCloseTo(47.0000625 - 0.0000625 + 0.000025 / 2, 8)
    expect(d.lon).toBeCloseTo(8.0000625 - 0.0000625 + 0.00003125 + 0.00003125 / 2, 8)
  })

  it('a full code alone, with words after it, in a plus.codes link', () => {
    near('8FVC2222+22', 47.0000625, 8.0000625, 'en', 6)
    near('8fvc2222+22 Somewhere, Somecountry', 47.0000625, 8.0000625, 'en', 6)
    near('https://plus.codes/8FVC2222+22', 47.0000625, 8.0000625, 'en', 6)
  })

  it('a short code, a code inside other text and an impossible code are not taken', () => {
    expect(parsePaste('2222+22 Somewhere', 'en')).toBeNull()
    expect(parsePaste('see 8FVC2222+22', 'en')).toBeNull()
    expect(parsePaste('XXXX2222+22', 'en')).toBeNull()
  })
})

describe('smart paste: Wikipedia', () => {
  const ENG = 'Coordinates: 12°20′44″N 65°25′56″E / 12.34556°N 65.43222°E / 12.34556; 65.43222 (Tower)'

  it('the English line: records agree, the most precise is taken', () => {
    near(ENG, 12.34556, 65.43222, 'en', 5)
    near(ENG, 12.34556, 65.43222, 'ru', 5)
  })

  it('Russian and Ukrainian hemisphere words, icon text glued after', () => {
    near('12°20′44″ с. ш. 65°25′56″ в. д.HGЯO', 12 + 20 / 60 + 44 / 3600, 65 + 25 / 60 + 56 / 3600, 'ru')
    near('33°51′35″ ю. ш. 151°12′40″ в. д.', -(33 + 51 / 60 + 35 / 3600), 151 + 12 / 60 + 40 / 3600, 'ru')
    near('Координаты: 40°41′21″ с. ш. 74°02′40″ з. д.', 40 + 41 / 60 + 21 / 3600, -(74 + 2 / 60 + 40 / 3600), 'ru')
    near('12°20′44″ пн. ш. 65°25′56″ сх. д.', 12 + 20 / 60 + 44 / 3600, 65 + 25 / 60 + 56 / 3600, 'uk')
    near('33°51′35″ пд. ш. 74°02′40″ зх. д.', -(33 + 51 / 60 + 35 / 3600), -(74 + 2 / 60 + 40 / 3600), 'uk')
    // Words of another language of the program are found too.
    near('12°20′44″ пн. ш. 65°25′56″ сх. д.', 12 + 20 / 60 + 44 / 3600, 65 + 25 / 60 + 56 / 3600, 'en')
  })

  it('the links H G Я O after a Russian record, glued, spaced or on lines', () => {
    const lat = 40 + 41 / 60 + 21 / 3600
    const lon = -(74 + 2 / 60 + 40 / 3600)
    near('40°41′21″ с. ш. 74°02′40″ з. д.HGЯO', lat, lon, 'ru')
    near('40°41′21″ с. ш. 74°02′40″ з. д. H G Я O', lat, lon, 'ru')
    near('40°41′21″ с. ш. 74°02′40″ з. д.\nH\nG\nЯ\nO', lat, lon, 'ru')
  })

  it('the addresses of the links G, Я, O and H (GeoHack) of a Russian record', () => {
    near('https://maps.google.com/maps?ll=40.689167,-74.044444&q=40.689167,-74.044444&spn=0.01,0.01&t=h&hl=ru', 40.689167, -74.044444)
    near('https://yandex.ru/maps/?ll=-74.044444,40.689167&pt=-74.044444,40.689167&spn=0.01,0.01&l=sat,skl', 40.689167, -74.044444)
    near('https://www.openstreetmap.org/?mlat=40.689167&mlon=-74.044444&zoom=16', 40.689167, -74.044444)
    near('https://geohack.toolforge.org/geohack.php?language=ru&pagename=X&params=40_41_21_N_74_02_40_W_type:landmark', 40.689167, -74.044444)
    near('https://geohack.toolforge.org/geohack.php?params=40.689167_N_74.044444_W_scale:10000', 40.689167, -74.044444)
    near('https://geohack.toolforge.org/geohack.php?params=40.689167;-74.044444', 40.689167, -74.044444)
    // English Wikipedia: minutes without a leading zero, attributes after the coordinates.
    near('https://geohack.toolforge.org/geohack.php?pagename=Statue_of_Liberty&params=40_41_21_N_74_2_40_W_region:US-NY_type:landmark_scale:5000', 40.689167, -74.044444)
  })

  it('records that do not agree: not taken', () => {
    expect(parsePaste('12°20′N 65°25′E / 10.0; 20.0', 'en')).toBeNull()
  })
})

describe('smart paste: limits and plain pairs', () => {
  it('a plain pair is read as before (§ 4.12)', () => {
    near('12.34556, 65.43222', 12.34556, 65.43222)
    expect(parsePaste('49,84193, 24,03152', 'en')).toBeNull()
  })

  it('text that is not coordinates', () => {
    expect(parsePaste('', 'en')).toBeNull()
    expect(parsePaste('Room 12 / floor 3', 'en')).toBeNull()
    expect(parsePaste('https://example.com/?lat=1', 'en')).toBeNull()
  })

  it(`text longer than ${PASTE_MAX_LENGTH} characters is not parsed`, () => {
    expect(parsePaste('12.34556, 65.43222' + ' '.repeat(PASTE_MAX_LENGTH), 'en')).toBeNull()
  })
})

describe('smart paste: a link to a Wikipedia article', () => {
  it('the request by the title, also from a link to the map of the article', () => {
    const url = wikipediaRequest('https://ru.wikipedia.org/wiki/%D0%A1%D1%82%D0%B0%D1%82%D1%83%D1%8F_%D0%A1%D0%B2%D0%BE%D0%B1%D0%BE%D0%B4%D1%8B#/maplink/0')!
    const u = new URL(url)
    expect(u.host).toBe('ru.wikipedia.org')
    expect(u.searchParams.get('titles')).toBe('Статуя Свободы')
    expect(u.searchParams.get('prop')).toBe('coordinates')
    expect(new URL(wikipediaRequest('https://en.m.wikipedia.org/wiki/Statue_of_Liberty')!).searchParams.get('titles')).toBe('Statue of Liberty')
  })

  it('not a Wikipedia article: no request', () => {
    expect(wikipediaRequest('https://example.org/wiki/Statue_of_Liberty')).toBeNull()
    expect(wikipediaRequest('see https://en.wikipedia.org/wiki/Statue_of_Liberty')).toBeNull()
    expect(wikipediaRequest('https://en.wikipedia.org/wiki/%E0%A4%A')).toBeNull()
  })

  it('the primary coordinates from the answer; none — null', () => {
    const answer = { query: { pages: [{ title: 'X', coordinates: [{ lat: 40.689167, lon: -74.044444, primary: '', globe: 'earth' }] }] } }
    expect(wikipediaCoords(answer)).toEqual({ lat: 40.689167, lon: -74.044444 })
    expect(wikipediaCoords({ query: { pages: [{ title: 'Y' }] } })).toBeNull()
    expect(wikipediaCoords({ query: { pages: [{ title: 'Z', missing: true }] } })).toBeNull()
    expect(wikipediaCoords(null)).toBeNull()
  })
})
