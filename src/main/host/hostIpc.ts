import { z } from 'zod'
import { IPC } from '@shared/ipc'
import type { Logger } from '@shared/log/logger'
import type { DiscoveredLobbyInfo, SettingsPreset } from '@shared/host'
import type { PresetStore } from '../presets'
import type { HostService } from './hostService'

const StartArgs = z.object({ name: z.string().trim().min(1).max(60), port: z.number().int().min(1024).max(65535) })
const PresetArgs = z.object({ name: z.string().max(60), settings: z.record(z.string(), z.unknown()) })

/** IPC хоста, автопоиска и пресетов. Ошибки аргументов → ответ с ошибкой и запись в лог. */
export function registerHostIpc(deps: {
  handle(channel: string, listener: (...args: unknown[]) => unknown): void
  host: HostService
  presets: PresetStore
  discovered: () => DiscoveredLobbyInfo[]
  log: Logger
}) {
  const log = deps.log.child('host.ipc')
  deps.handle(IPC.hostStart, async (_e, raw) => {
    const args = StartArgs.safeParse(raw)
    if (!args.success) {
      log.warn('hostStart: неверные аргументы', { raw, issues: args.error.issues })
      return { ok: false, code: 'error', message: 'invalid arguments' }
    }
    return deps.host.start(args.data)
  })
  deps.handle(IPC.hostStop, () => deps.host.stop())
  deps.handle(IPC.hostInfo, () => deps.host.info())
  deps.handle(IPC.hostDiagnostics, () => deps.host.diagnostics())
  deps.handle(IPC.discoveryList, () => deps.discovered())
  deps.handle(IPC.presetsList, () => deps.presets.list())
  deps.handle(IPC.presetsSave, (_e, raw) => {
    const args = PresetArgs.safeParse(raw)
    if (!args.success) return { ok: false, message: 'invalid arguments' }
    try {
      deps.presets.save(args.data as SettingsPreset)
      return { ok: true }
    } catch (e) {
      log.info('пресет не сохранён', { name: args.data.name, err: e })
      return { ok: false, message: e instanceof Error ? e.message : String(e) }
    }
  })
  deps.handle(IPC.presetsRemove, (_e, raw) => {
    if (typeof raw !== 'string') return { ok: false }
    deps.presets.remove(raw)
    return { ok: true }
  })
}
