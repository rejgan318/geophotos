import type { Clocks } from './clock'
import { comparePhotos } from './metadata'
import type { Photo } from './photo'
import { samePath } from './recent'

/**
 * The project (tz.md, § 3.1): what the strip is made of — files opened from a folder plus files
 * added later from any folders, minus those taken off the strip. Opening starts a new project;
 * adding files keeps it. It is named by its folder, kept at exit and for each folder of Open
 * Recent, and comes back as it was left (§ 7.1). Files that appear in the folder on disk later do
 * not join it by themselves (since 0.45.0).
 */
export interface Project {
  /** The folder it was opened from; null — only added files. */
  folder: string | null
  /** Photos from the subfolders of the folder are loaded too (a whole folder opened, § 3.2). */
  subfolders: boolean
  /**
   * The files of the folder in the project (Open Photos…, § 3.1; a whole folder becomes the list
   * of its files once read). Null — the whole folder as it is on disk, minus `removed`: only a
   * project not read yet, or one kept by a version before 0.45.0.
   */
  picked: string[] | null
  /** Files added outside the folder (and its loaded subfolders), in the order they came. */
  added: string[]
  /** Files of the folder taken off the strip (a whole folder, `picked` null). */
  removed: string[]
  /**
   * Where photos were last added to this project from (Add Photos…, dropped files): its dialog
   * opens there; null — nothing added yet, it opens in the folder of the project (tz.md, § 3.1).
   */
  addFrom: string | null
  /** Corrections of the cameras' clocks (tz.md, § 3.9.8), by camera model; the files keep their times. */
  clocks: Clocks
}

export const EMPTY_PROJECT: Project = { folder: null, subfolders: false, picked: null, added: [], removed: [], addFrom: null, clocks: {} }

const norm = (p: string): string => p.replace(/\//g, '\\').replace(/\\+$/, '')

/** The folder a file is in. */
export function parentOf(path: string): string {
  const p = norm(path)
  const i = p.lastIndexOf('\\')
  if (i < 0) return ''
  // "E:\photo.jpg" → "E:\" (a root keeps its slash).
  return i === 2 && p[1] === ':' ? p.slice(0, 3) : p.slice(0, i)
}

/** Whether the path is inside the folder, at any level (not the folder itself). */
export function isUnder(path: string, folder: string): boolean {
  const f = norm(folder).toLowerCase()
  const p = norm(path).toLowerCase()
  return p.length > f.length + 1 && p.startsWith(f.endsWith('\\') ? f : `${f}\\`)
}

/**
 * Name of a photo in the strip, status bar and photo view (tz.md, § 3.2): the path from the
 * opened folder for its files (`2024-05\IMG_0001.jpg`), the full path for other added files.
 */
export function displayName(folder: string | null, path: string): string {
  const p = norm(path)
  if (folder && isUnder(p, folder)) {
    const f = norm(folder)
    return p.slice(f.endsWith('\\') ? f.length : f.length + 1)
  }
  return p
}

/** Whether a file is one the opened folder itself loads (the folder, or its subfolders if loaded). */
export function inFolder(project: Project, path: string): boolean {
  const { folder } = project
  if (!folder) return false
  return project.subfolders ? isUnder(path, folder) : samePath(parentOf(path), folder)
}

/**
 * The folder the window title names (tz.md, § 4.13): the opened one; without it, the folder
 * of the first added file; '' when the project is empty.
 */
export function titleFolder(project: Project): string {
  if (project.folder) return project.folder
  const first = project.added[0]
  return first ? parentOf(first) : ''
}

/** Whether the project has nothing in it: no folder (or none of its files), no added files. */
export function isEmptyProject(project: Project): boolean {
  return (!project.folder || project.picked?.length === 0) && project.added.length === 0
}

const has = (list: readonly string[], path: string): boolean => list.some((p) => samePath(p, path))
const without = (list: readonly string[], paths: readonly string[]): string[] => list.filter((p) => !has(paths, p))

/**
 * The project after files were added (Add Files…, dropped files, § 3.1): files of the folder
 * taken off earlier come back (out of `removed`), others join `added`. Files already in it are
 * left as they are.
 */
export function withAdded(project: Project, paths: readonly string[]): Project {
  // A project of chosen files: files of its folder join that list.
  if (project.picked) {
    const picked = [...project.picked]
    const added = [...project.added]
    for (const p of paths) {
      if (has(picked, p) || has(added, p)) continue
      if (inFolder(project, p)) picked.push(p)
      else added.push(p)
    }
    return { ...project, picked, added }
  }
  const back = paths.filter((p) => inFolder(project, p))
  const others = paths.filter((p) => !inFolder(project, p) && !has(project.added, p))
  const added = [...project.added]
  for (const p of others) if (!has(added, p)) added.push(p)
  return { ...project, added, removed: without(project.removed, back) }
}

/** The project after files were taken off the strip (Del, § 6.6). */
export function withRemoved(project: Project, paths: readonly string[]): Project {
  if (project.picked) return { ...project, picked: without(project.picked, paths), added: without(project.added, paths) }
  const ofFolder = paths.filter((p) => inFolder(project, p) && !has(project.removed, p))
  return { ...project, added: without(project.added, paths), removed: [...project.removed, ...ofFolder] }
}

/**
 * The project after files taken off the strip came back (Ctrl+Z after Del, § 6.6): each to where it
 * was in the project before (`before`); what has changed since — added files, clocks — stays.
 * `now` null — nothing was left on the strip.
 */
export function withReturned(now: Project | null, before: Project, paths: readonly string[]): Project {
  if (!now) return before
  // The strip had been emptied and begun again with added files: it is the project of the folder again.
  const base = now.folder || !before.folder ? now : { ...now, folder: before.folder, subfolders: before.subfolders, picked: before.picked ? [] : null }
  const ofFolder = paths.filter((p) => !!before.picked && has(before.picked, p))
  const rest = paths.filter((p) => !ofFolder.includes(p))
  if (!base.picked) return withAdded(base, paths)
  return {
    ...base,
    picked: [...base.picked, ...without(ofFolder, base.picked)],
    added: [...without(base.added, ofFolder), ...without(rest, base.added)]
  }
}

/**
 * Photos of the strip in time order (tz.md, § 4.2) with their ids renumbered from 0: after
 * files were added or taken off. What goes with each photo (`T`) keeps its place by it.
 */
export function renumber<T extends { photo: Photo }>(items: readonly T[]): T[] {
  return [...items]
    .sort((a, b) => comparePhotos(a.photo, b.photo))
    .map((it, id) => ({ ...it, photo: { ...it.photo, id } }))
}

/**
 * The photo to be current after some were taken off the strip (§ 6.6): the next one in the
 * strip after the last of them, else the nearest one before it; null if none is left.
 * `order` is the strip before; returns a photo of it that stays.
 */
export function afterRemoval(order: readonly number[], removed: ReadonlySet<number>): number | null {
  let last = -1
  order.forEach((id, i) => {
    if (removed.has(id)) last = i
  })
  if (last < 0) return null
  for (let i = last + 1; i < order.length; i++) if (!removed.has(order[i]!)) return order[i]!
  for (let i = last - 1; i >= 0; i--) if (!removed.has(order[i]!)) return order[i]!
  return null
}
