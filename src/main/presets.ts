import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { GameSettingsSchema } from '@core/game/settings'
import type { Logger } from '@shared/log/logger'
import type { SettingsPreset } from '@shared/host'
import { withFsRetry } from './fsRetry'

export interface PresetStore {
  list(): SettingsPreset[]
  /** Сохраняет (перезаписывает пресет с тем же именем). */
  save(preset: SettingsPreset): void
  remove(name: string): void
}

const MAX_NAME = 60

function isValid(p: unknown): p is SettingsPreset {
  if (typeof p !== 'object' || p === null) return false
  const { name, settings } = p as Record<string, unknown>
  if (typeof name !== 'string' || !name.trim() || name.length > MAX_NAME) return false
  if (typeof settings !== 'object' || settings === null) return false
  return GameSettingsSchema.safeParse({ ...GameSettingsSchema.parse({}), ...settings }).success
}

export function createPresetStore(file: string, log: Logger): PresetStore {
  const plog = log.child('presets')
  let presets: SettingsPreset[] = []
  if (existsSync(file)) {
    try {
      const raw: unknown = JSON.parse(readFileSync(file, 'utf8'))
      if (!Array.isArray(raw)) throw new Error('not an array')
      presets = raw.filter(isValid)
      if (presets.length !== raw.length) plog.warn('часть пресетов отброшена как неверные', { file, kept: presets.length, total: raw.length })
    } catch (e) {
      plog.warn('файл пресетов повреждён, начинаю с пустого списка', { file, err: e })
      presets = []
    }
  }

  const persist = () => {
    const tmp = `${file}.tmp`
    writeFileSync(tmp, JSON.stringify(presets, null, 2))
    withFsRetry(() => renameSync(tmp, file))
  }

  return {
    list: () => presets.map((p) => ({ name: p.name, settings: structuredClone(p.settings) })),
    save(preset) {
      const name = preset.name.trim()
      const candidate = { name, settings: preset.settings }
      if (!isValid(candidate)) throw new Error(`invalid preset: ${JSON.stringify(preset.name)}`)
      const idx = presets.findIndex((p) => p.name === name)
      if (idx >= 0) presets[idx] = candidate
      else presets.push(candidate)
      persist()
      plog.info('пресет сохранён', { name })
    },
    remove(name) {
      presets = presets.filter((p) => p.name !== name)
      persist()
      plog.info('пресет удалён', { name })
    },
  }
}
