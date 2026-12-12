import { describe, expect, it } from 'vitest'
import { cssVariables, DARK, DEFAULT_THEME, exportTheme, isThemeSettings, LIGHT, parseThemeFile, resolvePalette } from './themeSettings'

describe('themeSettings', () => {
  it('системная тема следует prefers-color-scheme', () => {
    expect(resolvePalette(DEFAULT_THEME, true).bg).toBe(DARK.bg)
    expect(resolvePalette(DEFAULT_THEME, false).bg).toBe(LIGHT.bg)
  })
  it('явные светлая/тёмная/своя', () => {
    expect(resolvePalette({ ...DEFAULT_THEME, mode: 'light' }, true).bg).toBe(LIGHT.bg)
    expect(resolvePalette({ ...DEFAULT_THEME, mode: 'dark' }, false).bg).toBe(DARK.bg)
    const p = resolvePalette({ ...DEFAULT_THEME, mode: 'custom', custom: { bg: '#000000', accent: '#ff00ff' } }, false)
    expect(p).toMatchObject({ bg: '#000000', accent: '#ff00ff', dark: true })
  })
  it('битые цвета в своей теме → тёмная тема по умолчанию', () => {
    expect(resolvePalette({ ...DEFAULT_THEME, mode: 'custom', custom: { bg: 'red', accent: '#ff00ff' } }, false).bg).toBe(DARK.bg)
  })
  it('isThemeSettings отбрасывает мусор', () => {
    expect(isThemeSettings(DEFAULT_THEME)).toBe(true)
    expect(isThemeSettings({ mode: 'neon' })).toBe(false)
    expect(isThemeSettings(null)).toBe(false)
  })
  it('экспорт и импорт файла темы', () => {
    const text = exportTheme('Ночь', { bg: '#000000', accent: '#ff00ff', text: '#ffffff' })
    expect(parseThemeFile(text)).toEqual({ name: 'Ночь', input: { bg: '#000000', accent: '#ff00ff', text: '#ffffff' } })
    expect(() => parseThemeFile('{}')).toThrow()
    expect(() => parseThemeFile('{"name":"x","colors":{"bg":"black","accent":"#000000"}}')).toThrow()
    expect(() => parseThemeFile('мусор')).toThrow()
  })
  it('CSS-переменные', () => {
    const vars = cssVariables(resolvePalette({ ...DEFAULT_THEME, mode: 'light' }, false))
    expect(vars).toMatchObject({ '--bg': LIGHT.bg, '--accent': LIGHT.accent, 'color-scheme': 'light' })
    expect(Object.keys(vars)).toEqual(expect.arrayContaining(['--surface', '--text', '--muted', '--accent-text', '--border', '--error', '--warning', '--success']))
  })
})
