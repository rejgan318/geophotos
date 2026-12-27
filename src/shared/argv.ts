const CURRENT = '--current'

/**
 * `--current "<file>"` (tz.md, § 3.1): the photo to select, alone, among those given — the plug-in for
 * Lightroom passes its current photo; null — no such parameter.
 */
export function currentFromArgv(args: readonly string[]): string | null {
  const i = args.indexOf(CURRENT)
  return (i >= 0 && args[i + 1]) || null
}

/**
 * What to open from the launch parameters (tz.md, § 3.1): every argument that is an existing
 * folder or file, in their order. Switches (starting with "-") and the app's own folder (in
 * development) are skipped, as well as the file of `--current`.
 */
export function pathsFromArgv(args: string[], exists: (p: string) => boolean, appPath?: string): string[] {
  const norm = (p: string): string => p.replace(/[\\/]+$/, '').toLowerCase()
  const app = appPath ? norm(appPath) : undefined
  return args.filter((a, i) => args[i - 1] !== CURRENT && !!a && !a.startsWith('-') && a !== '.' && !(app && norm(a) === app) && exists(a))
}
