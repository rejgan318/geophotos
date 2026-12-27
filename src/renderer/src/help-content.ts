/**
 * Help → Keyboard Shortcuts (F1): keys, mouse actions and marks of the program.
 * The list is data here and its texts are `help.*` keys of the language files, so adding a
 * key to the program means adding a line here; a missing translation shows English.
 */
export type Row =
  | { keys: string[]; text: string; gap?: boolean }
  | { action: string; text: string }
  /** A thing on the map drawn as it looks there (help.ts). */
  | { sample: Sample; text: string }

export type Sample = 'pin' | 'pinSelected' | 'track' | 'hint' | 'mark' | 'favorite'

export interface Section {
  title: string
  rows: Row[]
}

/** Key names are text keys where a language may have its own word (Space → «Пробел»). */
export const SECTIONS: Section[] = [
  {
    title: 'help.keyboard',
    rows: [
      // In the order of work, in groups (a gap before each): the strip, choosing, the view,
      // the map, placing and saving.
      { keys: ['Ctrl+O'], text: 'help.open' },
      { keys: ['Ctrl+Shift+O'], text: 'help.addFiles' },
      { keys: ['Del'], text: 'help.delete' },
      // Alternatives in one frame, by spaces, so that the row is as short as the others.
      { keys: ['← → ↑ ↓', 'Home End PgUp PgDn'], text: 'help.select', gap: true },
      { keys: ['Shift+…', 'Ctrl+A'], text: 'help.selectMany' },
      { keys: ['help.key.space'], text: 'help.photoView', gap: true },
      { keys: ['G'], text: 'help.grid' },
      { keys: ['Ctrl+help.key.wheel', 'Ctrl+±', 'Ctrl+0'], text: 'help.gridZoom' },
      { keys: ['T'], text: 'help.thumbnails' },
      { keys: ['F'], text: 'help.filter' },
      { keys: ['C'], text: 'help.showOnMap', gap: true },
      { keys: ['Ctrl+← → ↑ ↓'], text: 'help.panMap' },
      { keys: ['help.key.plus', '−'], text: 'help.zoomMap' },
      { keys: ['Ctrl+F'], text: 'help.findPlace' },
      { keys: ['Ctrl+1…9'], text: 'help.favoriteKey' },
      { keys: ['Alt+←', 'Alt+→'], text: 'help.backForward' },
      { keys: ['Ctrl+C', 'Ctrl+V'], text: 'help.copyPaste', gap: true },
      { keys: ['Ctrl+Del'], text: 'help.clearCoords' },
      { keys: ['Ctrl+Z', 'Ctrl+Y'], text: 'help.undo' },
      { keys: ['Ctrl+S'], text: 'help.save' }
    ]
  },
  {
    // Mouse actions are plain text (no key frames): first the strip, then the map, the photo view,
    // then Explorer.
    title: 'help.mouse',
    rows: [
      { action: 'help.action.doubleClick', text: 'help.doubleClick' },
      { action: 'help.action.dragToMap', text: 'help.dragToMap' },
      { action: 'help.action.dragToPhoto', text: 'help.dragToPhoto' },
      { action: 'help.action.dropOnTrack', text: 'help.dropOnTrack' },
      { action: 'help.action.shiftDropOnTrack', text: 'help.shiftDropOnTrack' },
      { action: 'help.action.shiftDropOnPhoto', text: 'help.shiftDropOnPhoto' },
      { action: 'help.action.dragMarker', text: 'help.dragMarker' },
      { action: 'help.action.boxSelect', text: 'help.boxSelect' },
      { action: 'help.action.direction', text: 'help.direction' },
      { action: 'help.action.rightClickMap', text: 'help.rightClickMap' },
      { action: 'help.action.rightClickGroup', text: 'help.rightClickGroup' },
      { action: 'help.action.zoomPhoto', text: 'help.zoomPhoto' },
      { action: 'help.action.dropFromExplorer', text: 'help.dropFromExplorer' }
    ]
  },
  {
    // Only the map: the badges of a thumbnail and the counters of the status bar explain
    // themselves in their tooltips (author's decision 2026-12-01).
    title: 'help.marksMap',
    rows: [
      // Each drawn as it looks on the map, all at one scale (help.ts).
      { sample: 'pin', text: 'help.markPhoto' },
      { sample: 'pinSelected', text: 'help.markSelected' },
      { sample: 'track', text: 'help.markTrack' },
      { sample: 'hint', text: 'help.markTrackHint' },
      { sample: 'mark', text: 'help.markPlace' },
      { sample: 'favorite', text: 'help.markFavorite' }
    ]
  }
]

/** All text keys the help uses (checked against the language files by a test). */
export function helpTextKeys(): string[] {
  const keys = new Set<string>(['help.title', 'help.close'])
  for (const section of SECTIONS) {
    keys.add(section.title)
    for (const row of section.rows) {
      keys.add(row.text)
      if ('action' in row) keys.add(row.action)
      if ('keys' in row) for (const k of row.keys) for (const part of k.split('+')) if (part.startsWith('help.')) keys.add(part)
    }
  }
  return [...keys]
}

