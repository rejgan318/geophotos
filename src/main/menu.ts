import { Menu, type MenuItemConstructorOptions } from 'electron'
import type { Translate } from '@shared/i18n'
import { placeMenuItems, type PlaceMenuItem, type PlaceMenuKind, type StripFilter, type StripPosition } from '@shared/ipc'
import type { ContextItem, ContextItemState } from '@shared/context-menu'
import { BUILTIN_UTILITIES, type UtilityRef } from '@shared/utilities'

export interface MenuHandlers {
  openFolder(): void
  addFiles(): void
  openRecent(folder: string): void
  clearRecent(): void
  save(): void
  saveSelected(): void
  copyCoords(): void
  pasteCoords(): void
  clearCoords(): void
  editData(kind: 'address' | 'altitude'): void
  setDirection(): void
  removeFromStrip(): void
  selectAll(): void
  openSettings(): void
  openLogs(): void
  exit(): void
  toggleView(): void
  showOnMap(): void
  toggleThumbnails(): void
  undo(): void
  redo(): void
  findPlace(): void
  toggleGrid(): void
  setStripPosition(position: StripPosition): void
  nextFilter(): void
  setLanguage(code: string): void
  runUtility(ref: UtilityRef): void
  shortcuts(): void
  about(): void
}

/** Ids of menu items that are enabled and disabled while the program runs. */
export const MENU_ID = {
  save: 'file.save',
  saveSelected: 'file.saveSelected',
  undo: 'edit.undo',
  redo: 'edit.redo',
  copyCoords: 'edit.copyCoords',
  pasteCoords: 'edit.pasteCoords',
  clearCoords: 'edit.clearCoords',
  address: 'edit.address',
  altitude: 'edit.altitude',
  setDirection: 'edit.setDirection',
  removeFromStrip: 'edit.removeFromStrip',
  selectAll: 'edit.selectAll',
  photoView: 'view.photo',
  showOnMap: 'view.showOnMap',
  thumbnails: 'view.thumbnails',
  grid: 'view.grid',
  strip: { bottom: 'view.strip.bottom', left: 'view.strip.left' },
  filter: 'view.filter'
} as const

/** Id of an item of Tools → Utilities (tz.md, § 6.10): enabled by the selection. */
export function utilityItemId(ref: UtilityRef): string {
  return 'builtin' in ref ? `tools.utility.${ref.builtin}` : `tools.utility.user.${ref.user}`
}

/** Names of the filters in View → Filter: … (tz.md, § 4.9). */
const FILTER_NAME: Record<StripFilter, string> = {
  all: 'menu.filterAll',
  coords: 'menu.filterCoords',
  noCoords: 'menu.filterNoCoords',
  modified: 'menu.filterModified'
}

/**
 * Get or Delete in the Edit items of the address and the altitude (tz.md, § 4.9, 0.51.0): as in the
 * photo's context menu. Electron on Windows does not change a label of a built menu: it is built anew.
 */
export interface MenuData {
  address: 'get' | 'delete'
  altitude: 'get' | 'delete'
}

/** Traditional window menu (tz.md, § 4.9). Reload and developer tools exist only in development. */
export function buildMenu(
  t: Translate,
  h: MenuHandlers,
  recent: string[],
  dev: boolean,
  languages: { list: { code: string; name: string }[]; current: string } = { list: [], current: '' },
  filter: StripFilter = 'all',
  locked = false,
  data: MenuData = { address: 'get', altitude: 'get' },
  userUtilities: readonly string[] = []
): Menu {
  const recentItems: MenuItemConstructorOptions[] = recent.length
    ? [
        // "&" would turn the next letter of a path into a shortcut: double it. The number is the
        // shortcut instead (tz.md, § 3.1): 1…9, then 0 — digits are the same in every language.
        ...recent.map((folder, i) => ({ label: `&${(i + 1) % 10}  ${folder.replace(/&/g, '&&')}`, click: () => h.openRecent(folder) })),
        { type: 'separator' as const },
        { label: t('menu.clearRecent'), click: h.clearRecent }
      ]
    : [{ label: t('menu.noRecent'), enabled: false }]

  const template: MenuItemConstructorOptions[] = [
    {
      label: t('menu.file'),
      submenu: [
        { label: t('menu.openFolder'), accelerator: 'CmdOrCtrl+O', click: h.openFolder },
        { label: t('menu.addFiles'), accelerator: 'CmdOrCtrl+Shift+O', click: h.addFiles },
        { label: t('menu.openRecent'), submenu: recentItems },
        { type: 'separator' },
        { id: MENU_ID.save, label: t('menu.save'), accelerator: 'CmdOrCtrl+S', click: h.save, enabled: false },
        { id: MENU_ID.saveSelected, label: t('menu.saveSelected'), click: h.saveSelected, enabled: false },
        { type: 'separator' },
        { label: t('menu.exit'), click: h.exit }
      ]
    }
  ]
  // Edit (tz.md, § 4.9): what the keys already do, made visible — Ctrl+C copies coordinates, not
  // the photo. The window handles the keys (text fields keep their own copy, paste and select all),
  // so the shortcuts are only shown here, not registered.
  const editItem = (id: string, label: string, accelerator: string, click: () => void): MenuItemConstructorOptions => ({
    id,
    label: t(label),
    accelerator,
    registerAccelerator: false,
    enabled: false,
    click
  })
  template.push({
    label: t('menu.edit'),
    submenu: [
      // Undo / Redo of coordinate changes until Save (tz.md, § 6.6): plain items — what was undone
      // the status bar says afterwards.
      editItem(MENU_ID.undo, 'menu.undo', 'CmdOrCtrl+Z', h.undo),
      editItem(MENU_ID.redo, 'menu.redo', 'CmdOrCtrl+Y', h.redo),
      { type: 'separator' },
      editItem(MENU_ID.copyCoords, 'menu.copyCoords', 'CmdOrCtrl+C', h.copyCoords),
      editItem(MENU_ID.pasteCoords, 'menu.pasteCoords', 'CmdOrCtrl+V', h.pasteCoords),
      editItem(MENU_ID.clearCoords, 'menu.clearCoords', 'CmdOrCtrl+Delete', h.clearCoords),
      { type: 'separator' },
      // The context menu's items for the selected photos, here to be found (tz.md, § 4.9, 0.51.0).
      { id: MENU_ID.address, label: t(data.address === 'get' ? 'menu.getAddress' : 'menu.deleteAddress'), enabled: false, click: () => h.editData('address') },
      { id: MENU_ID.altitude, label: t(data.altitude === 'get' ? 'menu.getAltitude' : 'menu.deleteAltitude'), enabled: false, click: () => h.editData('altitude') },
      { id: MENU_ID.setDirection, label: t('menu.setDirection'), enabled: false, click: h.setDirection },
      { type: 'separator' },
      editItem(MENU_ID.removeFromStrip, 'menu.removeFromStrip', 'Delete', h.removeFromStrip),
      { type: 'separator' },
      editItem(MENU_ID.selectAll, 'menu.selectAll', 'CmdOrCtrl+A', h.selectAll),
      { type: 'separator' },
      // The search field with the history and the favourite places (tz.md, § 5.3); the window handles the key.
      { label: t('menu.findPlace'), accelerator: 'CmdOrCtrl+F', registerAccelerator: false, click: h.findPlace }
    ]
  })
  // View: map / photo (Space; the window handles the key, so Space still types in text fields)
  // and the filter of the status bar counter (tz.md, §§ 4.9, 4.13).
  const devItems: MenuItemConstructorOptions[] = dev
    ? [
        { type: 'separator' },
        { label: t('menu.reload'), role: 'reload' },
        { label: t('menu.devTools'), role: 'toggleDevTools' }
      ]
    : []
  template.push({
    label: t('menu.view'),
    submenu: [
      {
        id: MENU_ID.photoView,
        label: t('menu.photoView'),
        type: 'checkbox',
        accelerator: 'Space',
        registerAccelerator: false,
        click: h.toggleView
      },
      {
        id: MENU_ID.showOnMap,
        label: t('menu.showOnMap'),
        accelerator: 'C',
        registerAccelerator: false,
        click: h.showOnMap
      },
      {
        id: MENU_ID.thumbnails,
        label: t('menu.thumbnails'),
        type: 'checkbox',
        accelerator: 'T',
        registerAccelerator: false,
        click: h.toggleThumbnails
      },
      { type: 'separator' },
      // Layout (tz.md, §§ 4.1, 4.17): where the strip is, and the strip over the whole window.
      {
        label: t('menu.stripPosition'),
        submenu: (['bottom', 'left'] as const).map((p) => ({
          id: MENU_ID.strip[p],
          label: t(p === 'bottom' ? 'menu.stripBottom' : 'menu.stripLeft'),
          type: 'radio' as const,
          checked: p === 'bottom',
          click: () => h.setStripPosition(p)
        }))
      },
      {
        id: MENU_ID.grid,
        label: t('menu.grid'),
        type: 'checkbox',
        accelerator: 'G',
        registerAccelerator: false,
        click: h.toggleGrid
      },
      { type: 'separator' },
      // One item named after the filter in force; a click or F switches to the next one. Electron
      // cannot relabel a built menu on Windows, so the menu is rebuilt when the filter changes.
      {
        id: MENU_ID.filter,
        label: t('menu.filter', { name: t(FILTER_NAME[filter]) }),
        accelerator: 'F',
        registerAccelerator: false,
        click: h.nextFilter
      },
      ...devItems
    ]
  })
  // Tools: the language, the utilities, the settings file and the log folder (tz.md, §§ 2.3, 6.10, 8.2, 6.9).
  // Addresses and altitudes are in the context menu of a photo since 0.49.0 (§§ 5.5, 5.6).
  template.push({
    label: t('menu.tools'),
    submenu: [
      // Each language named in itself (tz.md, § 2.3); applied after a restart (§ 8.5).
      {
        label: t('menu.language'),
        submenu: languages.list.map(({ code, name }) => ({
          label: name,
          type: 'radio' as const,
          checked: code === languages.current,
          click: () => h.setLanguage(code)
        }))
      },
      // exiftool utilities for the selected photos (tz.md, § 6.10): the built-in ones, then those of
      // the settings, named as written there ("&" doubled: not an access key).
      {
        label: t('menu.utilities'),
        submenu: [
          ...BUILTIN_UTILITIES.map((id) => ({ id: utilityItemId({ builtin: id }), label: t(`utility.${id}`), enabled: false, click: () => h.runUtility({ builtin: id }) })),
          ...(userUtilities.length ? [{ type: 'separator' as const }] : []),
          ...userUtilities.map((name, i) => ({ id: utilityItemId({ user: i }), label: name.replace(/&/g, '&&'), enabled: false, click: () => h.runUtility({ user: i }) }))
        ]
      },
      { type: 'separator' },
      { label: t('menu.openSettings'), click: h.openSettings },
      { label: t('menu.openLogs'), click: h.openLogs }
    ]
  })
  template.push({
    label: t('menu.help'),
    submenu: [
      { label: t('menu.shortcuts'), accelerator: 'F1', click: h.shortcuts },
      { type: 'separator' },
      { label: t('menu.about'), click: h.about }
    ]
  })
  // Help or About open in the window (tz.md, § 4.9): the menu bar waits, as for a modal window.
  if (locked) for (const item of template) item.enabled = false
  return Menu.buildFromTemplate(template)
}

/** Labels and shown keys of the context menu items: the same as in the Edit and View menus (tz.md, § 4.19). */
const CONTEXT: Record<ContextItem, { label: string; accelerator?: string }> = {
  showOnMap: { label: 'menu.showOnMap', accelerator: 'C' },
  openGoogleMaps: { label: 'menu.openGoogleMaps' },
  setDirection: { label: 'menu.setDirection' },
  getAddress: { label: 'menu.getAddress' },
  deleteAddress: { label: 'menu.deleteAddress' },
  getAltitude: { label: 'menu.getAltitude' },
  deleteAltitude: { label: 'menu.deleteAltitude' },
  copyCoords: { label: 'menu.copyCoords', accelerator: 'CmdOrCtrl+C' },
  pasteCoords: { label: 'menu.pasteCoords', accelerator: 'CmdOrCtrl+V' },
  clearCoords: { label: 'menu.clearCoords', accelerator: 'CmdOrCtrl+Delete' },
  removeFromStrip: { label: 'menu.removeFromStrip', accelerator: 'Delete' },
  showInExplorer: { label: 'menu.showInExplorer' },
  openDefault: { label: 'menu.openDefault' }
}

/** The context menu of a photo: Show on Map, the editing items, then the file ones. */
export function buildContextMenu(t: Translate, items: ContextItemState[], run: (item: ContextItem) => void): Menu {
  const template: MenuItemConstructorOptions[] = []
  items.forEach(({ item, enabled }, i) => {
    // Groups: the map items, the editing items, the file items.
    const prev = items[i - 1]?.item
    const mapItem = (x: ContextItem | undefined): boolean => x === 'showOnMap' || x === 'openGoogleMaps' || x === 'setDirection' || x === 'getAddress' || x === 'deleteAddress' || x === 'getAltitude' || x === 'deleteAltitude'
    if (prev && (item === 'showInExplorer' || (mapItem(prev) && !mapItem(item)))) template.push({ type: 'separator' })
    const c = CONTEXT[item]
    template.push({
      label: t(c.label),
      enabled,
      ...(c.accelerator ? { accelerator: c.accelerator, registerAccelerator: false } : {}),
      click: () => run(item)
    })
  })
  return Menu.buildFromTemplate(template)
}

const PLACE_LABEL: Record<PlaceMenuItem, string> = {
  assignSelected: 'menu.assignSelected',
  copyCoords: 'menu.copyCoords',
  openGoogleMaps: 'menu.openGoogleMaps',
  addFavorite: 'menu.addFavorite',
  removeMark: 'menu.removeMark',
  rename: 'menu.renameFavorite',
  removeFavorite: 'menu.removeFavorite'
}

/**
 * The menu of the mark or of a favourite place (tz.md, § 5.3): assigning the selected photos, the map
 * items, then the place ones. `canAssign` — there are selected photos.
 */
export function buildPlaceMenu(t: Translate, kind: PlaceMenuKind, canAssign: boolean, run: (item: PlaceMenuItem) => void): Menu {
  const template: MenuItemConstructorOptions[] = []
  for (const item of placeMenuItems(kind)) {
    if (item === 'copyCoords' || item === 'addFavorite' || item === 'rename') template.push({ type: 'separator' })
    const enabled = item !== 'assignSelected' || canAssign
    template.push({ label: t(PLACE_LABEL[item]), enabled, click: () => run(item) })
  }
  return Menu.buildFromTemplate(template)
}
