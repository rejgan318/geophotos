import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveLanguage } from '@shared/language'
import { listLanguages } from '../../src/main/locales'

describe('interface language (tz.md, § 2.3)', () => {
  const have = ['en', 'ru', 'uk']

  it('a chosen language wins', () => {
    expect(resolveLanguage('uk', ['ru-RU'], have)).toBe('uk')
    expect(resolveLanguage('en', ['ru-RU'], have)).toBe('en')
  })

  it('"auto": the language of Windows if the program has it, else English', () => {
    expect(resolveLanguage('auto', ['ru-RU', 'en-US'], have)).toBe('ru')
    expect(resolveLanguage('auto', ['uk'], have)).toBe('uk')
    expect(resolveLanguage('auto', ['de-DE', 'uk-UA'], have)).toBe('uk')
    expect(resolveLanguage('auto', ['de-DE', 'fr-FR'], have)).toBe('en')
    expect(resolveLanguage('auto', [], have)).toBe('en')
  })

  it('Tools → Language lists the locale files, each named in itself: English, Ukrainian, Russian', () => {
    expect(listLanguages(join(import.meta.dirname, '../../locales'))).toEqual([
      { code: 'en', name: 'English' },
      { code: 'uk', name: 'Українська' },
      { code: 'ru', name: 'Русский' }
    ])
  })

  it('other languages follow English, Ukrainian and Russian by code', () => {
    const dir = mkdtempSync(join(tmpdir(), 'gp-locales-'))
    for (const [code, name] of [['ru', 'Русский'], ['pl', 'Polski'], ['uk', 'Українська'], ['de', 'Deutsch'], ['en', 'English']])
      writeFileSync(join(dir, `${code}.json`), JSON.stringify({ 'language.name': name }))
    expect(listLanguages(dir).map((l) => l.code)).toEqual(['en', 'uk', 'ru', 'de', 'pl'])
    rmSync(dir, { recursive: true })
  })
})
