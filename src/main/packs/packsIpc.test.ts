import { describe, expect, it, vi, type Mock } from 'vitest'
import { clone, minimalPack } from '@core/pack/fixtures'
import { exportPackXml } from '@core/pack/xml/exportXml'
import { createLogger } from '@shared/log/logger'
import { IPC } from '@shared/ipc'
import type { PackStore } from './packStore'
import { registerPacksIpc, type PacksIpcDeps } from './packsIpc'

const enc = (s: string) => new TextEncoder().encode(s)

function setup(over: Partial<PacksIpcDeps> = {}) {
  const handlers = new Map<string, (...args: unknown[]) => unknown>()
  const lines: string[] = []
  const store = {
    list: vi.fn(() => ({ packs: [], broken: [] })),
    get: vi.fn(),
    importFile: vi.fn((): unknown => ({ ok: true, summary: { id: 'mine' }, issues: [], replaced: false })),
    duplicate: vi.fn(() => 'standard-copy'),
    remove: vi.fn(),
    removeBroken: vi.fn(),
    exportXml: vi.fn(() => '<pack/>'),
    exportArchive: vi.fn(() => new Uint8Array([0x50, 0x4b])),
    savePack: vi.fn((): unknown => ({ ok: true, issues: [] })),
  } satisfies { [K in keyof PackStore]: Mock }
  const deps: PacksIpcDeps = {
    handle: (ch, fn) => void handlers.set(ch, fn),
    store: store as unknown as PackStore,
    log: createLogger({ sink: { write: (l) => void lines.push(l) }, module: 't', minLevel: 'debug' }),
    pickFile: vi.fn(async () => 'C:/packs/mine.xml'),
    pickSavePath: vi.fn(async (name: string) => `C:/out/${name}`),
    readFile: vi.fn(async () => enc(exportPackXml(clone(minimalPack())))),
    writeFile: vi.fn(async () => {}),
    newToken: () => 'tok-1',
    ...over,
  }
  registerPacksIpc(deps)
  const call = (ch: string, ...args: unknown[]) => Promise.resolve(handlers.get(ch)!({ sender: {} }, ...args))
  return { deps, store, call, lines, handlers }
}

describe('registerPacksIpc', () => {
  it('регистрирует все каналы паков', () => {
    const { handlers } = setup()
    expect([...handlers.keys()].sort()).toEqual(
      [IPC.packsList, IPC.packsImport, IPC.packsExport, IPC.packsDuplicate, IPC.packsRemove, IPC.packsRemoveBroken, IPC.packsGet, IPC.packsSave].sort(),
    )
  })

  it('импорт: отмена диалога → cancelled, файл не читается', async () => {
    const { call, deps } = setup({ pickFile: async () => undefined })
    expect(await call(IPC.packsImport)).toEqual({ ok: false, reason: 'cancelled' })
    expect(deps.readFile).not.toHaveBeenCalled()
  })

  it('импорт: читает выбранный файл и отдаёт результат хранилища с именем файла', async () => {
    const { call, store } = setup()
    expect(await call(IPC.packsImport)).toMatchObject({ ok: true, fileName: 'mine.xml' })
    expect(store.importFile).toHaveBeenCalledWith('mine.xml', expect.any(Uint8Array), { replace: false })
  })

  it('импорт: «уже есть» → токен; повтор с токеном и replace заменяет без диалога', async () => {
    const { call, store, deps } = setup()
    store.importFile.mockReturnValueOnce({ ok: false, reason: 'exists', id: 'mine', issues: [] })
    const first = (await call(IPC.packsImport)) as { token?: string }
    expect(first).toMatchObject({ ok: false, reason: 'exists', token: 'tok-1' })
    await call(IPC.packsImport, { token: 'tok-1', replace: true })
    expect(deps.pickFile).toHaveBeenCalledTimes(1)
    expect(store.importFile).toHaveBeenLastCalledWith('mine.xml', expect.any(Uint8Array), { replace: true })
  })

  it('импорт: чужой или старый токен не даёт прочитать произвольный файл', async () => {
    const { call, deps } = setup()
    expect(await call(IPC.packsImport, { token: 'подделка', replace: true })).toMatchObject({ ok: false, reason: 'error' })
    expect(deps.readFile).not.toHaveBeenCalled()
  })

  it('экспорт пишет XML или архив по выбранному пути', async () => {
    const { call, deps } = setup()
    expect(await call(IPC.packsExport, { id: 'standard', format: 'xml' })).toEqual({ ok: true, path: 'C:/out/standard.xml' })
    expect(deps.writeFile).toHaveBeenCalledWith('C:/out/standard.xml', '<pack/>')
    expect(await call(IPC.packsExport, { id: 'standard', format: 'archive' })).toEqual({
      ok: true,
      path: 'C:/out/standard.bunkerpack',
    })
  })

  it('экспорт: отмена диалога → cancelled', async () => {
    const { call } = setup({ pickSavePath: async () => undefined })
    expect(await call(IPC.packsExport, { id: 'standard', format: 'xml' })).toEqual({ ok: false, reason: 'cancelled' })
  })

  it('неверные аргументы → ошибка в ответе и запись в лог, без исключения', async () => {
    const { call, lines } = setup()
    expect(await call(IPC.packsExport, { id: 42, format: 'pdf' })).toMatchObject({ ok: false, reason: 'error' })
    expect(await call(IPC.packsRemove, null)).toMatchObject({ ok: false, reason: 'error' })
    expect(lines.some((l) => l.includes('"warn"') && l.includes('packsExport'))).toBe(true)
  })

  it('исключение хранилища превращается в ошибку ответа и пишется в лог с id', async () => {
    const { call, store, lines } = setup()
    store.remove.mockImplementation(() => {
      throw new Error('cannot remove built-in pack: standard')
    })
    expect(await call(IPC.packsRemove, 'standard')).toEqual({
      ok: false,
      reason: 'error',
      message: 'cannot remove built-in pack: standard',
    })
    expect(lines.some((l) => l.includes('"error"') && l.includes('standard'))).toBe(true)
  })

  it('копия возвращает id; удаление нечитаемого файла', async () => {
    const { call, store } = setup()
    expect(await call(IPC.packsDuplicate, 'standard')).toEqual({ ok: true, id: 'standard-copy' })
    expect(await call(IPC.packsRemoveBroken, 'x.bunkerpack')).toEqual({ ok: true })
    expect(store.removeBroken).toHaveBeenCalledWith('x.bunkerpack')
  })
})

describe('редактор: получить и сохранить пак', () => {
  it('get возвращает пак; неизвестный — undefined', async () => {
    const { call, store } = setup()
    store.get.mockReturnValueOnce({ pack: { id: 'x' }, images: new Map() })
    expect(await call(IPC.packsGet, 'x')).toEqual({ id: 'x' })
    expect(await call(IPC.packsGet, 'nope')).toBeUndefined()
  })
  it('save передаёт пак и прежний id', async () => {
    const { call, store } = setup()
    expect(await call(IPC.packsSave, { pack: { id: 'p' }, previousId: 'old' })).toEqual({ ok: true, issues: [] })
    expect(store.savePack).toHaveBeenCalledWith({ id: 'p' }, 'old')
    expect(await call(IPC.packsSave, 'мусор')).toMatchObject({ ok: false, reason: 'error' })
  })
})
