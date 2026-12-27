import { copyFile, mkdir, open, readdir, rename, rm, stat, truncate, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, extname, join } from 'node:path'
import type { ExifTool } from './exiftool'
import { looksLikeMp4, motionCut, motionXmpArgs, outcomeOf, type FileOutcome } from '@shared/utilities'

/** The result for one file: what became of it, why (for the log), and what exiftool printed. */
export interface FileResult {
  path: string
  outcome: FileOutcome
  message: string | null
  output: string
}

/** Runs the arguments of a utility on one file (tz.md, § 6.10): the path is added, nothing else. */
export async function runOnFile(exiftool: ExifTool, args: readonly string[], path: string, readOnly: boolean): Promise<FileResult> {
  try {
    const { stdout, stderr } = await exiftool.run([...args, path])
    const out = stdout.toString('utf8')
    const { outcome, message } = outcomeOf(out, stderr, readOnly)
    return { path, outcome, message, output: joinOutput(out, stderr) }
  } catch (e) {
    return { path, outcome: 'error', message: String(e), output: '' }
  }
}

function joinOutput(stdout: string, stderr: string): string {
  return [stdout.trimEnd(), stderr.trimEnd()].filter((s) => s).join('\n')
}

/** Tags that tell how a Motion Photo is laid out, and the warnings of exiftool about the file. */
const MOTION_READ = ['-n', '-struct', '-a', '-ContainerDirectory', '-XMP-GCamera:all', '-EmbeddedVideoFile', '-MotionPhotoVideo', '-Warning']

async function readMotion(exiftool: ExifTool, path: string): Promise<Record<string, unknown>> {
  return (await exiftool.json([...MOTION_READ, path]))[0] ?? {}
}

function warnings(rec: Record<string, unknown>): Set<string> {
  const w = rec['Warning']
  return new Set((Array.isArray(w) ? w : w === undefined ? [] : [w]).map(String))
}

async function readTail(path: string, offset: number, length: number): Promise<Buffer> {
  const f = await open(path, 'r')
  try {
    const buf = Buffer.alloc(length)
    const { bytesRead } = await f.read(buf, 0, length, offset)
    return buf.subarray(0, bytesRead)
  } finally {
    await f.close()
  }
}

/**
 * Remove Motion Photo Video (tz.md, § 6.10; author's decision 2026-12-02). exiftool cannot delete
 * only the video: `-trailer:all=` takes the HDR gain map before it too. So the video is cut off
 * the end of the file, but only when exiftool agrees where it is:
 * 1. its length comes from the XMP directory exiftool reads, and it is the last part of the file;
 * 2. an MP4 starts there, and the bytes to the end are exactly the video exiftool extracts;
 * 3. the cut and the XMP fix (by exiftool) are done on a copy next to the file, and exiftool reads
 *    the copy again: no video, no Motion Photo marks, no new warnings, the gain map whole;
 * 4. only then the copy replaces the file. Anything else — the file is not touched.
 */
export async function removeMotionVideo(exiftool: ExifTool, path: string): Promise<FileResult> {
  const fail = (message: string): FileResult => ({ path, outcome: 'error', message, output: message })
  let tmp: string | null = null
  try {
    const size = (await stat(path)).size
    const rec = await readMotion(exiftool, path)
    const cut = motionCut(size, rec)
    if (!cut.ok) {
      if (cut.reason === 'none') return { path, outcome: 'skipped', message: 'no video inside', output: 'No video inside the file.' }
      return fail(cut.reason === 'unsupported' ? 'The format of this motion photo is not supported' : 'The video is not where the XMP of the file says')
    }
    const tail = await readTail(path, cut.offset, cut.length)
    if (!looksLikeMp4(tail)) return fail('No MP4 video where the XMP of the file says it starts')
    const video = await exiftool.binary(path, cut.tag)
    if (!video || !video.equals(tail)) return fail('The end of the file is not the video exiftool reads')

    tmp = join(dirname(path), `${basename(path, extname(path))}.geophotos-tmp${extname(path)}`)
    await copyFile(path, tmp)
    await truncate(tmp, cut.offset)
    const { stdout, stderr } = await exiftool.run([...motionXmpArgs(cut.keep), tmp])
    const written = outcomeOf(stdout.toString('utf8'), stderr, false)
    if (written.outcome !== 'changed') return fail(`exiftool did not fix the XMP: ${written.message ?? 'nothing written'}`)

    const after = await readMotion(exiftool, tmp)
    if (after['MotionPhoto'] !== undefined || after['MicroVideo'] !== undefined || after['MotionPhotoVideo'] !== undefined) {
      return fail('The copy still has the Motion Photo marks')
    }
    if (await exiftool.binary(tmp, cut.tag)) return fail('The copy still has the video')
    const before = warnings(rec)
    const fresh = [...warnings(after)].filter((w) => !before.has(w))
    if (fresh.length) return fail(`exiftool warns about the copy: ${fresh.join('; ')}`)
    const gainMap = cut.keep?.find((i) => i.Semantic === 'GainMap')
    if (gainMap?.Length) {
      const map = await exiftool.binary(tmp, 'GainMapImage')
      if (!map || map.length !== Number(gainMap.Length)) return fail('The HDR gain map of the copy is not whole')
    }
    await rename(tmp, path)
    tmp = null
    const message = `video of ${cut.length} bytes removed`
    return { path, outcome: 'changed', message, output: `Motion photo video removed (${cut.length} bytes).` }
  } catch (e) {
    return fail(String(e))
  } finally {
    if (tmp) await rm(tmp, { force: true }).catch(() => undefined)
  }
}

/** Where the output of utilities is put to be opened (tz.md, § 6.10); emptied at the next start. */
export function outputFolder(): string {
  return join(tmpdir(), 'GeoPhotos', 'utilities')
}

/** One text file, a section per file; its path. */
export async function writeOutput(title: string, results: readonly FileResult[]): Promise<string> {
  const dir = outputFolder()
  await mkdir(dir, { recursive: true })
  const d = new Date()
  const two = (n: number): string => String(n).padStart(2, '0')
  // Local time, as Explorer shows it: "2026-12-02 11-33-28".
  const stamp = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}-${two(d.getMinutes())}-${two(d.getSeconds())}`
  const file = join(dir, `${title.replace(/[\\/:*?"<>|]/g, '_')} ${stamp}.txt`)
  const text = results.map((r) => `======== ${r.path}\r\n${r.output.replace(/\r?\n/g, '\r\n')}\r\n`).join('\r\n')
  // A BOM: Notepad and others take the file as UTF-8 for sure.
  await writeFile(file, '﻿' + text, 'utf8')
  return file
}

/** The output files of an earlier run go (tz.md, § 6.10). */
export async function clearOutput(): Promise<void> {
  const dir = outputFolder()
  const names = await readdir(dir).catch(() => [] as string[])
  await Promise.all(names.map((n) => rm(join(dir, n), { force: true }).catch(() => undefined)))
}
