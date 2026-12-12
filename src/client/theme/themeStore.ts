import { create } from 'zustand'
import type { ThemeInput } from '@shared/theme/palette'
import { createSetting, type StorageLike } from '../storage/localSettings'
import { cssVariables, DEFAULT_THEME, isThemeSettings, resolvePalette, type ThemeMode, type ThemeSettings } from './themeSettings'

function storage(): StorageLike {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    /* недоступно */
  }
  const mem = new Map<string, string>()
  return { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) }
}

const setting = createSetting<ThemeSettings>(storage(), 'kb.theme', DEFAULT_THEME, isThemeSettings)

const prefersDark = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: dark)').matches

/** Применить палитру к документу. */
export function applyTheme(s: ThemeSettings) {
  if (typeof document === 'undefined') return
  const vars = cssVariables(resolvePalette(s, prefersDark()))
  for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v)
}

interface ThemeState extends ThemeSettings {
  setMode(mode: ThemeMode): void
  setCustom(input: ThemeInput): void
  saveCustom(name: string): void
  useSaved(name: string): void
  removeSaved(name: string): void
  importTheme(name: string, input: ThemeInput): void
}

export const useTheme = create<ThemeState>((set, get) => {
  const commit = (patch: Partial<ThemeSettings>) => {
    const next: ThemeSettings = { mode: get().mode, custom: get().custom, saved: get().saved, ...patch }
    setting.set(next)
    applyTheme(next)
    set(patch)
  }
  return {
    ...setting.get(),
    setMode: (mode) => commit({ mode }),
    setCustom: (custom) => commit({ custom, mode: 'custom' }),
    saveCustom: (name) => commit({ saved: [...get().saved.filter((t) => t.name !== name), { name, input: get().custom }] }),
    useSaved: (name) => {
      const t = get().saved.find((x) => x.name === name)
      if (t) commit({ custom: t.input, mode: 'custom' })
    },
    removeSaved: (name) => commit({ saved: get().saved.filter((t) => t.name !== name) }),
    importTheme: (name, input) => commit({ saved: [...get().saved.filter((t) => t.name !== name), { name, input }], custom: input, mode: 'custom' }),
  }
})

/** Применить при запуске и следить за сменой системной темы. */
export function initTheme() {
  applyTheme(useTheme.getState())
  if (typeof matchMedia !== 'undefined') {
    matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme(useTheme.getState()))
  }
}
