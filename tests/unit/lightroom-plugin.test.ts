import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, win32 } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Lua in JavaScript (no types of its own): the plug-in runs in it with a stand-in for Lightroom. */
const { lua, lauxlib, lualib, to_luastring: toLua, to_jsstring: toJs } = createRequire(import.meta.url)('fengari') as any

const PLUGIN = join(import.meta.dirname, '../../lightroom/GeoPhotos.lrplugin')
const source = (name: string): string => readFileSync(join(PLUGIN, name), 'utf8')

/** The part of Lightroom the plug-in uses. `photos` — what getMultipleSelectedOrAllPhotos gives. */
const LIGHTROOM = `
  _PLUGIN = { path = PLUGIN_PATH }
  commands, messages = {}, {}
  local modules = {
    LrApplication = { activeCatalog = function()
      return {
        getMultipleSelectedOrAllPhotos = function() return photos end,
        getTargetPhoto = function() return target and { getRawMetadata = function() return target end } end,
        batchGetRawMetadata = function( _, list, keys )
          assert( keys[ 1 ] == 'path' )
          local r = {}
          for _, p in ipairs( list ) do r[ p ] = { path = p.path } end
          return r
        end,
      }
    end },
    LrDialogs = { message = function( text, info, style ) messages[ #messages + 1 ] = style .. ': ' .. text end },
    LrFileUtils = { exists = function( path ) return not absent[ path ] and 'file' or false end },
    LrPathUtils = {
      parent = function( path ) return path:match( '^(.+)\\\\[^\\\\]+$' ) end,
      child = function( path, name ) return path .. '\\\\' .. name end,
    },
    LrTasks = {
      startAsyncTask = function( f ) f() end,
      sleep = function() end,
      execute = function( command ) commands[ #commands + 1 ] = command return 0 end,
    },
  }
  function import( name ) return assert( modules[ name ], name ) end
`

const quote = (s: string): string => `'${s.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`

/** Runs a Lua text and returns the strings of a list it leaves in a global. */
function run(code: string, lists: string[]): string[][] {
  const L = lauxlib.luaL_newstate()
  lualib.luaL_openlibs(L)
  if (lauxlib.luaL_dostring(L, toLua(code))) throw new Error(toJs(lua.lua_tostring(L, -1)))
  return lists.map((name) => {
    const items: string[] = []
    lua.lua_getglobal(L, toLua(name))
    for (let i = 1; lua.lua_rawgeti(L, -1, i) !== lua.LUA_TNIL; i++) {
      items.push(toJs(lua.lua_tostring(L, -1)))
      lua.lua_pop(L, 1)
    }
    return items
  })
}

const ROOT = 'C:\\Users\\me\\AppData\\Local\\Programs\\GeoPhotos'
const EXE = `${ROOT}\\GeoPhotos.exe`

function open(paths: string[], absent: string[] = [], target: string | null = paths[0] ?? null, plugin = `${ROOT}\\resources\\lightroom\\GeoPhotos.lrplugin`): { commands: string[]; messages: string[]; passed: string[]; selected: string[] } {
  const [commands, messages] = run(
    [
      `PLUGIN_PATH = ${quote(plugin)}`,
      `target = ${target === null ? 'nil' : quote(target)}`,
      `photos = { ${paths.map((p) => `{ path = ${quote(p)} }`).join(', ')} }`,
      `absent = { ${absent.map((p) => `[ ${quote(p)} ] = true`).join(', ')} }`,
      LIGHTROOM,
      source('OpenInGeoPhotos.lua')
    ].join('\n'),
    ['commands', 'messages']
  )
  const args = commands!.map((c) => [...c.slice(c.indexOf(EXE) + EXE.length + 1).matchAll(/ "([^"]+)"/g)].map((m) => m[1]!))
  // The first is of --current.
  return { commands: commands!, messages: messages!, passed: args.flatMap((a) => a.slice(1)), selected: args.map((a) => a[0]!) }
}

describe('the plug-in for Lightroom Classic (tz.md, § 2.7)', () => {
  it('one command in the File menu, its script is there', () => {
    const [item] = run(
      `local info = ( function() ${source('Info.lua')} end )()
       assert( info.LrToolkitIdentifier and info.LrPluginName and info.LrSdkVersion )
       local m = info.LrExportMenuItems
       item = { m[ 1 ].title, m[ 1 ].file, tostring( #m ) }`,
      ['item']
    )
    expect(item).toEqual(['Open in &GeoPhotos', 'OpenInGeoPhotos.lua', '1'])
  })

  it('starts GeoPhotos next to it with the files, without waiting for it', () => {
    const r = open(['D:\\Фото 1\\IMG_1.jpg', 'D:\\Фото 1\\IMG_2.CR2'], [], 'D:\\Фото 1\\IMG_2.CR2')
    expect(r.commands).toEqual([`"start "" "${EXE}" --current "D:\\Фото 1\\IMG_2.CR2" "D:\\Фото 1\\IMG_1.jpg" "D:\\Фото 1\\IMG_2.CR2" >nul 2>nul"`])
    expect(r.messages).toEqual([])
  })

  it('a virtual copy — once; a missing file is skipped and counted', () => {
    const r = open(['D:\\a.jpg', 'D:\\a.jpg', 'D:\\gone.jpg', 'D:\\b.jpg'], ['D:\\gone.jpg'])
    expect(r.passed).toEqual(['D:\\a.jpg', 'D:\\b.jpg'])
    expect(r.messages).toEqual(['warning: Photos not found on disk and not opened: 1'])
  })

  it('many files go in several commands, each within the limit of cmd.exe, none lost', () => {
    const paths = Array.from({ length: 400 }, (_, i) => win32.join('T:\\Архив\\Фото с длинным именем папки, как бывает в жизни', `IMG_${i}.jpg`))
    const r = open(paths, [], paths[300])
    // Every command names the current photo: whichever comes last, it stays the selected one.
    expect(new Set(r.selected)).toEqual(new Set([paths[300]]))
    expect(r.passed).toEqual(paths)
    expect(r.commands.length).toBeGreaterThan(1)
    for (const c of r.commands) expect(c.length).toBeLessThan(8191)
    // Counted in characters, not in the bytes of UTF-8.
    expect(r.commands[0]!.length).toBeGreaterThan(7500)
  })

  it('no current photo, or it is not on disk — the first file is the selected one', () => {
    expect(open(['D:\\a.jpg', 'D:\\b.jpg'], [], null).selected).toEqual(['D:\\a.jpg'])
    expect(open(['D:\\gone.jpg', 'D:\\b.jpg'], ['D:\\gone.jpg'], 'D:\\gone.jpg').selected).toEqual(['D:\\b.jpg'])
  })

  it('nothing to open — nothing starts; moved out of the GeoPhotos folder — a message', () => {
    expect(open([]).commands).toEqual([])
    expect(open(['D:\\gone.jpg'], ['D:\\gone.jpg']).commands).toEqual([])
    const lost = open(['D:\\a.jpg'], ['D:\\x\\GeoPhotos.exe'], null, 'D:\\x\\y\\z\\GeoPhotos.lrplugin')
    expect(lost.commands).toEqual([])
    expect(lost.messages).toEqual(['critical: GeoPhotos.exe was not found.'])
  })
})
