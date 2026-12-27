import type { WriteInfo, WriteStep } from './write-plan'

/**
 * Writing the corrections of the cameras' clocks into the files (tz.md, § 9.3 «Поправка часов по
 * снимку и запись поправок в файлы»; Tools → Utilities): what one photo needs, by its format.
 */

/** One shift of a date tag by whole seconds, as exiftool takes it: "-EXIF:ModifyDate+=1:03:00". */
export function shiftArg(tag: string, seconds: number): string {
  const s = Math.abs(Math.round(seconds))
  const two = (n: number): string => String(n).padStart(2, '0')
  return `-${tag}${seconds < 0 ? '-=' : '+='}${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`
}

/** "YYYY-MM-DD HH:MM:SS" (the time of a photo in the program) as exiftool writes a date. */
export function exifTime(wall: string): string {
  return wall.replace(/^(\d{4})-(\d\d)-(\d\d)/, '$1:$2:$3')
}

const COMMON = ['-overwrite_original']

/** The dates of XMP that Lightroom keeps (the shooting time — exif:DateTimeOriginal). */
const XMP_DATES = ['XMP-exif:DateTimeOriginal', 'XMP-xmp:CreateDate', 'XMP-photoshop:DateCreated']

/** The dates of a video exiftool writes (QuickTime, § 3.3.6); kept as they are, only moved. */
const VIDEO_DATES = [
  'QuickTime:CreateDate',
  'QuickTime:ModifyDate',
  'QuickTime:TrackCreateDate',
  'QuickTime:TrackModifyDate',
  'QuickTime:MediaCreateDate',
  'QuickTime:MediaModifyDate',
  'Keys:CreationDate',
  ...XMP_DATES
]

export type ClockPlan = { steps: WriteStep[] } | { skip: 'video' }

/**
 * Where the corrected time of a photo goes (tz.md, § 9.3):
 * - a photo the program writes into (JPEG, HEIC, PNG, TIFF, DNG): EXIF — the shooting and
 *   digitising time set to the corrected one, the modification time and the dates of the embedded
 *   XMP moved by the correction (moving touches only dates that are there);
 * - RAW, and any photo with `xmpOnly`: the sidecar (created if missing) — the file is not changed;
 * - sidecars there are: the corrected time, as they are read first (§ 4.2);
 * - a video exiftool writes: its QuickTime dates moved by the correction (a video keeps its
 *   modification time, -P); a video written only to a sidecar, or with `xmpOnly`, — skipped: its
 *   time is read from the file itself (§ 4.2);
 * - the MOV of an iPhone pair (`live`) — moved with its photo.
 * `wall` — the corrected time ("YYYY-MM-DD HH:MM:SS"), `seconds` — the correction.
 */
export function clockWritePlan(
  info: WriteInfo,
  wall: string,
  seconds: number,
  opts: { xmpOnly?: boolean; live?: WriteInfo | null } = {}
): ClockPlan {
  const time = exifTime(wall)
  // With the fraction of the second, by which Lightroom orders a burst; EXIF keeps its own (SubSec tags).
  const xmpSet = XMP_DATES.map((t) => `-${t}=${time}${info.subSec ? `.${info.subSec}` : ''}`)
  const sidecarStep = (s: { path: string; exists: boolean }, create = false): WriteStep => ({
    path: s.path,
    kind: 'sidecar',
    create: create && !s.exists,
    args: [...COMMON, ...xmpSet]
  })
  const existing = [info.fullSidecar, info.sidecar].filter((s): s is { path: string; exists: boolean; coords: boolean } => !!s?.exists)
  const videoStep = (v: WriteInfo): WriteStep => ({
    path: v.path,
    kind: 'file',
    create: false,
    args: [...COMMON, '-P', ...VIDEO_DATES.map((t) => shiftArg(t, seconds))]
  })
  if (info.video) {
    if (info.write === 'xmp' || opts.xmpOnly) return { skip: 'video' }
    return { steps: [videoStep(info)] }
  }
  const live = opts.live && opts.live.write === 'file' && !opts.xmpOnly ? [videoStep(opts.live)] : []
  if (info.write === 'xmp') {
    if (!info.sidecar) throw new Error(`No sidecar for ${info.path}`)
    const full = info.fullSidecar?.exists ? [sidecarStep(info.fullSidecar)] : []
    return { steps: [sidecarStep(info.sidecar, true), ...full] }
  }
  if (opts.xmpOnly) {
    const full = info.fullSidecar ?? { path: `${info.path}.xmp`, exists: false, coords: false }
    const own = info.sidecar?.exists ? [sidecarStep(info.sidecar)] : []
    return { steps: [sidecarStep(full, true), ...own] }
  }
  return {
    steps: [
      {
        path: info.path,
        kind: 'file',
        create: false,
        args: [
          ...COMMON,
          `-EXIF:DateTimeOriginal=${time}`,
          `-EXIF:CreateDate=${time}`,
          shiftArg('EXIF:ModifyDate', seconds),
          ...XMP_DATES.map((t) => shiftArg(t, seconds))
        ]
      },
      ...existing.map((s) => sidecarStep(s)),
      ...live
    ]
  }
}
