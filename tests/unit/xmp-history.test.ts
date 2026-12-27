import { describe, expect, it } from 'vitest'
import { agentName, historyArgs, historyOf, historyWhen, serialize } from '@shared/xmp-history'

describe('the XMP history mark (tz.md, § 6.11)', () => {
  it('names the program with its version', () => {
    expect(agentName('0.54.0')).toBe('GeoPhotos 0.54.0')
  })

  it('writes the local time with its offset', () => {
    const d = new Date(2026, 11, 4, 9, 5, 7)
    const off = -d.getTimezoneOffset()
    const z = `${off < 0 ? '-' : '+'}${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}:${String(Math.abs(off) % 60).padStart(2, '0')}`
    expect(historyWhen(d)).toBe(`2026:12:04 09:05:07${z}`)
  })

  it('escapes what has a meaning in exiftool structures', () => {
    expect(serialize({ A: 'x, y', B: 'a|b', C: '[1]', D: '{=}' })).toBe('{A=x|, y,B=a||b,C=|[1|],D=|{|=|}}')
    expect(serialize([{ A: 1 }, { A: 'z' }])).toBe('[{A=1},{A=z}]')
  })

  it('adds the event after another program\'s, with the creator tool only in a created sidecar', () => {
    const ev = '{Action=saved,Changed=/metadata,SoftwareAgent=GeoPhotos 0.54.0,When=W}'
    expect(historyArgs([], 'GeoPhotos 0.54.0', 'W')).toEqual([`-XMP-xmpMM:History+=${ev}`])
    expect(historyArgs([{ Action: 'saved', SoftwareAgent: 'Adobe Photoshop Lightroom' }], 'GeoPhotos 0.54.0', 'W', true)).toEqual([
      `-XMP-xmpMM:History+=${ev}`,
      '-XMP-xmp:CreatorTool=GeoPhotos 0.54.0'
    ])
  })

  it('replaces its own last event, keeping the ones before it', () => {
    const lr = { Action: 'derived', SoftwareAgent: 'Lightroom' }
    const ours = { Action: 'saved', SoftwareAgent: 'GeoPhotos 0.53.0', When: 'old' }
    expect(historyArgs([lr, ours], 'GeoPhotos 0.54.0', 'W')).toEqual([
      '-XMP-xmpMM:History=[{Action=derived,SoftwareAgent=Lightroom},{Action=saved,Changed=/metadata,SoftwareAgent=GeoPhotos 0.54.0,When=W}]'
    ])
    // An older mark of the program before another program's event is left alone.
    expect(historyArgs([ours, lr], 'GeoPhotos 0.54.0', 'W')[0]).toMatch(/^-XMP-xmpMM:History\+=/)
  })

  it('reads the history of an exiftool record: a list, a single event, none', () => {
    expect(historyOf({ History: [{ Action: 'a' }] })).toEqual([{ Action: 'a' }])
    expect(historyOf({ History: { Action: 'a' } })).toEqual([{ Action: 'a' }])
    expect(historyOf({})).toEqual([])
    expect(historyOf(undefined)).toEqual([])
  })
})
