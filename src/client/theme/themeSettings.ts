import { derivePalette, isHexColor, type Palette, type ThemeInput } from '@shared/theme/palette'

export type ThemeMode = 'system' | 'light' | 'dark' | 'custom'

export interface ThemeSettings {
  mode: ThemeMode
  /** Текущая своя тема (для mode = custom). */
  custom: ThemeInput
  /** Сохранённые свои темы. */
  saved: { name: string; input: ThemeInput }[]
}

export const LIGHT: ThemeInput = { bg: '#f4f1ea', accent: '#b5532a', surface: '#ffffff', text: '#1f1d1a' }
export const DARK: ThemeInput = { bg: '#17181a', accent: '#e0763f', surface: '#222427', text: '#ecebe8' }

export const DEFAULT_THEME: ThemeSettings = { mode: 'system', custom: { bg: '#10161c', accent: '#3fb6a8' }, saved: [] }

const validInput = (i: unknown): i is ThemeInput => {
  if (typeof i !== 'object' || i === null) return false
  const o = i as Record<string, unknown>
  const ok = (v: unknown) => typeof v === 'string' && isHexColor(v)
  return ok(o['bg']) && ok(o['accent']) && (o['surface'] === undefined || ok(o['surface'])) && (o['text'] === undefined || ok(o['text']))
}

/** Какая палитра действует сейчас. */
export function resolvePalette(s: ThemeSettings, prefersDark: boolean): Palette {
  switch (s.mode) {
    case 'light':
      return derivePalette(LIGHT)
    case 'dark':
      return derivePalette(DARK)
    case 'custom':
      return derivePalette(validInput(s.custom) ? s.custom : DARK)
    case 'system':
      return derivePalette(prefersDark ? DARK : LIGHT)
  }
}

/** Проверка значения из хранилища (битое → значение по умолчанию). */
export function isThemeSettings(v: unknown): v is ThemeSettings {
  if (typeof v !== 'object' || v === null) return false
  const o = v as Record<string, unknown>
  return (
    ['system', 'light', 'dark', 'custom'].includes(o['mode'] as string) &&
    validInput(o['custom']) &&
    Array.isArray(o['saved']) &&
    o['saved'].every((x) => typeof x === 'object' && x !== null && typeof (x as { name?: unknown }).name === 'string' && validInput((x as { input?: unknown }).input))
  )
}

/** Файл темы для обмена: { name, colors: { bg, accent, surface?, text? } }. */
export function exportTheme(name: string, input: ThemeInput): string {
  return JSON.stringify({ app: 'kosek-bunker-theme', name, colors: input }, null, 2)
}

export function parseThemeFile(text: string): { name: string; input: ThemeInput } {
  const o = JSON.parse(text) as { name?: unknown; colors?: unknown }
  if (typeof o?.name !== 'string' || !o.name.trim() || o.name.length > 60) throw new Error('theme: bad name')
  if (!validInput(o.colors)) throw new Error('theme: bad colors')
  const c = o.colors
  return { name: o.name.trim(), input: { bg: c.bg, accent: c.accent, ...(c.surface ? { surface: c.surface } : {}), ...(c.text ? { text: c.text } : {}) } }
}

/** CSS-переменные для :root. */
export function cssVariables(p: Palette): Record<string, string> {
  return {
    '--bg': p.bg,
    '--surface': p.surface,
    '--text': p.text,
    '--muted': p.muted,
    '--accent': p.accent,
    '--accent-text': p.accentText,
    '--border': p.border,
    '--error': p.error,
    '--warning': p.warning,
    '--success': p.success,
    'color-scheme': p.dark ? 'dark' : 'light',
  }
}
