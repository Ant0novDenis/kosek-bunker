import { z } from 'zod'
import { IPC } from '@shared/ipc'
import type { Logger } from '@shared/log/logger'
import type { PackActionResult, PackExportFormat, PackImportResponse, PackList } from '@shared/packs'
import type { PackStore } from './packStore'

/** Зависимости от Electron и fs вынесены, чтобы обработчики можно было тестировать. */
export interface PacksIpcDeps {
  handle(channel: string, listener: (...args: unknown[]) => unknown): void
  store: PackStore
  log: Logger
  /** Диалог выбора файла; undefined — отмена. */
  pickFile(): Promise<string | undefined>
  /** Диалог сохранения; undefined — отмена. */
  pickSavePath(defaultName: string, format: PackExportFormat): Promise<string | undefined>
  readFile(path: string): Promise<Uint8Array>
  writeFile(path: string, data: Uint8Array | string): Promise<void>
  /** Генератор токенов для повторного импорта. */
  newToken?: () => string
}

const ImportArgs = z.object({ token: z.string().max(100), replace: z.boolean() }).optional()
const ExportArgs = z.object({ id: z.string().min(1).max(64), format: z.enum(['xml', 'archive']) })
const IdArg = z.string().min(1).max(64)
const FileArg = z.string().min(1).max(260)

const TOKEN_TTL_MS = 10 * 60 * 1000

export function registerPacksIpc(deps: PacksIpcDeps): void {
  const log = deps.log.child('packs.ipc')
  const newToken = deps.newToken ?? (() => crypto.randomUUID())
  /** Токен → путь выбранного пользователем файла. Окно не может назвать произвольный путь. */
  const picked = new Map<string, { path: string; at: number }>()

  /** Обёртка: проверка аргументов схемой и превращение исключений в ответ с ошибкой. */
  function on<A, R>(channel: string, name: string, schema: z.ZodType<A>, fn: (args: A) => Promise<R> | R) {
    deps.handle(channel, async (_event: unknown, raw: unknown) => {
      const parsed = schema.safeParse(raw)
      if (!parsed.success) {
        log.warn(`${name}: неверные аргументы от окна`, { args: raw, issues: parsed.error.issues })
        return { ok: false, reason: 'error', message: 'invalid arguments' }
      }
      try {
        return await fn(parsed.data)
      } catch (e) {
        log.error(`${name}: ошибка`, { args: parsed.data, err: e })
        return { ok: false, reason: 'error', message: e instanceof Error ? e.message : String(e) }
      }
    })
  }

  on(IPC.packsList, 'packsList', z.undefined(), (): PackList => deps.store.list())

  on(IPC.packsImport, 'packsImport', ImportArgs, async (args): Promise<PackImportResponse | PackActionResult> => {
    let path: string | undefined
    if (args) {
      const entry = picked.get(args.token)
      if (!entry || Date.now() - entry.at > TOKEN_TTL_MS) {
        log.warn('packsImport: неизвестный или устаревший токен', { token: args.token })
        return { ok: false, reason: 'error', message: 'unknown import token' }
      }
      picked.delete(args.token)
      path = entry.path
    } else {
      path = await deps.pickFile()
      if (!path) return { ok: false, reason: 'cancelled' }
    }
    const fileName = path.split(/[\\/]/).pop() ?? path
    const bytes = await deps.readFile(path)
    const outcome = deps.store.importFile(fileName, bytes, { replace: args?.replace ?? false })
    if (!outcome.ok && outcome.reason === 'exists') {
      const token = newToken()
      picked.set(token, { path, at: Date.now() })
      return { ...outcome, fileName, token }
    }
    return { ...outcome, fileName }
  })

  on(IPC.packsExport, 'packsExport', ExportArgs, async ({ id, format }): Promise<PackActionResult<{ path: string }>> => {
    const ext = format === 'xml' ? 'xml' : 'bunkerpack'
    const path = await deps.pickSavePath(`${id}.${ext}`, format)
    if (!path) return { ok: false, reason: 'cancelled' }
    await deps.writeFile(path, format === 'xml' ? deps.store.exportXml(id) : deps.store.exportArchive(id))
    log.info('пак экспортирован', { id, format, path })
    return { ok: true, path }
  })

  on(IPC.packsDuplicate, 'packsDuplicate', IdArg, (id): PackActionResult<{ id: string }> => ({
    ok: true,
    id: deps.store.duplicate(id),
  }))

  on(IPC.packsRemove, 'packsRemove', IdArg, (id): PackActionResult => {
    deps.store.remove(id)
    return { ok: true }
  })

  on(IPC.packsGet, 'packsGet', IdArg, (id) => deps.store.get(id)?.pack)

  on(IPC.packsSave, 'packsSave', z.object({ pack: z.unknown(), previousId: IdArg.optional() }), ({ pack, previousId }) =>
    deps.store.savePack(pack, previousId),
  )

  on(IPC.packsRemoveBroken, 'packsRemoveBroken', FileArg, (file): PackActionResult => {
    deps.store.removeBroken(file)
    return { ok: true }
  })
}
