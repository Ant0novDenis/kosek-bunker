import { z } from 'zod'
import type { HostStartResult } from '@shared/host'
import { IPC } from '@shared/ipc'
import type { Logger } from '@shared/log/logger'
import type { HostService } from '../host/hostService'
import type { SaveStore } from './saveStore'

export interface SavesIpcDeps {
  handle(channel: string, listener: (...args: unknown[]) => unknown): void
  saves: SaveStore
  host: Pick<HostService, 'start'>
  log: Logger
  pickOpenPath(): Promise<string | undefined>
  pickSavePath(defaultName: string): Promise<string | undefined>
  readText(path: string): Promise<string>
  writeText(path: string, text: string): Promise<void>
}

const PortArg = z.object({ port: z.number().int().min(1024).max(65535) })

/** «Продолжить партию», удаление, экспорт и импорт сохранения (перенос на другой ПК). */
export function registerSavesIpc(deps: SavesIpcDeps): void {
  const log = deps.log.child('saves.ipc')
  const guard =
    <R>(name: string, fn: (raw: unknown) => Promise<R> | R) =>
    async (_e: unknown, raw: unknown) => {
      try {
        return await fn(raw)
      } catch (e) {
        log.error(`${name}: ошибка`, { err: e })
        return { ok: false, code: 'error', message: e instanceof Error ? e.message : String(e) }
      }
    }

  deps.handle(IPC.savesInfo, guard('savesInfo', () => deps.saves.info()))
  deps.handle(IPC.savesDiscard, guard('savesDiscard', () => deps.saves.clear()))

  deps.handle(
    IPC.savesResume,
    guard('savesResume', async (raw): Promise<HostStartResult> => {
      const { port } = PortArg.parse(raw)
      const snapshot = deps.saves.load()
      if (!snapshot) return { ok: false, code: 'error', message: 'no saved game' }
      log.info('продолжение сохранённой партии', { name: snapshot.name, port })
      return deps.host.start({ name: snapshot.name, port, restore: snapshot })
    }),
  )

  deps.handle(
    IPC.savesExport,
    guard('savesExport', async () => {
      const text = deps.saves.exportText()
      if (!text) return { ok: false, reason: 'error', message: 'no saved game' }
      const path = await deps.pickSavePath('kosek-bunker-save.json')
      if (!path) return { ok: false, reason: 'cancelled' }
      await deps.writeText(path, text)
      log.info('сохранение экспортировано', { path })
      return { ok: true, path }
    }),
  )

  deps.handle(
    IPC.savesImport,
    guard('savesImport', async (raw): Promise<HostStartResult | { ok: false; code: 'cancelled' }> => {
      const { port } = PortArg.parse(raw)
      const path = await deps.pickOpenPath()
      if (!path) return { ok: false, code: 'cancelled' }
      let snapshot
      try {
        snapshot = deps.saves.parse(await deps.readText(path))
      } catch (e) {
        log.info('файл сохранения не принят', { path, err: e })
        return { ok: false, code: 'error', message: e instanceof Error ? e.message : String(e) }
      }
      log.info('импорт сохранения', { path, name: snapshot.name })
      return deps.host.start({ name: snapshot.name, port, restore: snapshot })
    }),
  )
}
