import { ADDRESS_SVG, ALTITUDE_SVG, PENCIL_SVG, PHOTO_SVG, PIN_OFF_SVG, PIN_SVG, RING_SVG, STAR_SVG, TRACK_SVG } from './icons'

/**
 * Help → Keyboard Shortcuts (F1): keys, mouse actions and marks of the program.
 * The list is data here and its texts are `help.*` keys of the language files, so adding a
 * key to the program means adding a line here; a missing translation shows English.
 */
export type Row =
  | { keys: string[]; text: string }
  | { action: string; text: string }
  | { icon: string; color: string; text: string }

export interface Section {
  title: string
  rows: Row[]
}

/** Key names are text keys where a language may have its own word (Space → «Пробел»). */
export const SECTIONS: Section[] = [
  {
    title: 'help.keyboard',
    rows: [
      { keys: ['←', '→'], text: 'help.prevNext' },
      { keys: ['↑', '↓'], text: 'help.upDown' },
      { keys: ['Home', 'End'], text: 'help.firstLast' },
      { keys: ['Shift+←', 'Shift+→'], text: 'help.shiftArrows' },
      { keys: ['Ctrl+←', 'Ctrl+↑'], text: 'help.panMap' },
      { keys: ['help.key.plus', '−'], text: 'help.zoomMap' },
      { keys: ['PgUp', 'PgDn'], text: 'help.page' },
      { keys: ['help.key.space'], text: 'help.photoView' },
      { keys: ['C'], text: 'help.showOnMap' },
      { keys: ['T'], text: 'help.thumbnails' },
      { keys: ['F'], text: 'help.filter' },
      { keys: ['G'], text: 'help.grid' },
      { keys: ['Ctrl+help.key.wheel', 'Ctrl+±'], text: 'help.gridZoom' },
      { keys: ['Ctrl+A'], text: 'help.selectAll' },
      { keys: ['Ctrl+Z'], text: 'help.undo' },
      { keys: ['Ctrl+Y'], text: 'help.redo' },
      { keys: ['Ctrl+C'], text: 'help.copy' },
      { keys: ['Ctrl+V'], text: 'help.paste' },
      { keys: ['Del'], text: 'help.delete' },
      { keys: ['Ctrl+Del'], text: 'help.clearCoords' },
      { keys: ['Ctrl+S'], text: 'help.save' },
      { keys: ['Ctrl+O'], text: 'help.open' },
      { keys: ['Ctrl+Shift+O'], text: 'help.addFiles' },
      { keys: ['F1'], text: 'help.help' },
      { keys: ['Ctrl+F'], text: 'help.findPlace' },
      { keys: ['1…5'], text: 'help.recentKey' },
      { keys: ['Ctrl+1…9'], text: 'help.favoriteKey' },
      { keys: ['Alt+←', 'Alt+→'], text: 'help.backForward' }
    ]
  },
  {
    title: 'help.mouse',
    rows: [
      { keys: ['help.key.click'], text: 'help.click' },
      { keys: ['Ctrl+help.key.click'], text: 'help.ctrlClick' },
      { keys: ['Shift+help.key.click'], text: 'help.shiftClick' },
      { keys: ['help.key.doubleClick'], text: 'help.doubleClick' },
      { keys: ['help.key.rightClick'], text: 'help.contextMenu' },
      { action: 'help.action.doubleClickMap', text: 'help.doubleClickMap' },
      { action: 'help.action.dragToMap', text: 'help.dragToMap' },
      { action: 'help.action.dragToPhoto', text: 'help.dragToPhoto' },
      { action: 'help.action.dropOnTrack', text: 'help.dropOnTrack' },
      { action: 'help.action.shiftDropOnTrack', text: 'help.shiftDropOnTrack' },
      { action: 'help.action.dragMarker', text: 'help.dragMarker' },
      { keys: ['Ctrl+help.key.drag'], text: 'help.boxSelect' },
      { keys: ['Alt+help.key.drag'], text: 'help.direction' },
      { action: 'help.action.rightClickMap', text: 'help.rightClickMap' },
      { action: 'help.action.dropOnMark', text: 'help.dropOnMark' },
      { action: 'help.action.dropFromExplorer', text: 'help.dropFromExplorer' }
    ]
  },
  {
    title: 'help.marks',
    rows: [
      { icon: PIN_SVG, color: 'var(--badge)', text: 'help.markCoords' },
      { icon: PIN_SVG, color: 'var(--marker-selected)', text: 'help.markSelected' },
      { icon: PENCIL_SVG, color: 'var(--modified)', text: 'help.markModified' },
      { icon: ADDRESS_SVG, color: 'var(--badge)', text: 'help.markAddress' },
      { icon: ALTITUDE_SVG, color: 'var(--badge)', text: 'help.markAltitude' },
      { icon: PHOTO_SVG, color: 'var(--selected)', text: 'help.markFilters' },
      { icon: PIN_OFF_SVG, color: 'var(--no-coords)', text: 'help.markNoCoords' },
      { icon: TRACK_SVG, color: 'var(--selected)', text: 'help.markTrack' },
      { icon: RING_SVG, color: 'var(--marker-selected)', text: 'help.markTrackHint' },
      { icon: RING_SVG, color: '#ea4335', text: 'help.markPlace' },
      { icon: STAR_SVG, color: '#f9ab00', text: 'help.markFavorite' }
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

