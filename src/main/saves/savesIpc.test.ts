import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { newGame } from '@core/game/testkit'
import { IPC } from '@shared/ipc'
import { createLogger } from '@shared/log/logger'
import type { RoomSnapshot } from '../../server/room'
import { createSaveStore } from './saveStore'
import { registerSavesIpc } from './savesIpc'

const log = createLogger({ sink: { write: () => {} }, module: 't' })
const snap = (): RoomSnapshot => {
  const game = newGame(4)
  return {
    format: 1,
    savedAt: 1000,
    name: 'Сохранённое лобби',
    settings: game.settings,
    members: game.players.map((p) => ({ id: p.id, name: p.name, role: 'player', isHost: false, token: 't' + p.id })),
    game,
  }
}

function setup(over: Record<string, unknown> = {}) {
  const handlers = new Map<string, (...a: unknown[]) => unknown>()
  const saves = createSaveStore(mkdtempSync(join(tmpdir(), 'kb-sipc-')), log)
  const host = { start: vi.fn(async () => ({ ok: true as const, info: { port: 47800 } as never })) }
  const files = new Map<string, string>()
  registerSavesIpc({
    handle: (c, f) => void handlers.set(c, f),
    saves,
    host,
    log,
    pickOpenPath: async () => 'C:/in/save.json',
    pickSavePath: async (name) => `C:/out/${name}`,
    readText: async (p) => files.get(p) ?? '',
    writeText: async (p, t) => void files.set(p, t),
    ...over,
  })
  const call = (c: string, ...a: unknown[]) => Promise.resolve(handlers.get(c)!({}, ...a))
  return { saves, host, files, call }
}

describe('registerSavesIpc', () => {
  it('info → нет сохранения / есть сохранение', async () => {
    const { saves, call } = setup()
    expect(await call(IPC.savesInfo)).toBeUndefined()
    saves.write(snap())
    expect(await call(IPC.savesInfo)).toMatchObject({ name: 'Сохранённое лобби', players: 4 })
  })

  it('resume запускает лобби из снимка на указанном порту', async () => {
    const { saves, host, call } = setup()
    saves.write(snap())
    expect(await call(IPC.savesResume, { port: 47900 })).toMatchObject({ ok: true })
    expect(host.start).toHaveBeenCalledWith({ name: 'Сохранённое лобби', port: 47900, restore: expect.objectContaining({ format: 1 }) })
  })

  it('resume без сохранения — ошибка, без запуска', async () => {
    const { host, call } = setup()
    expect(await call(IPC.savesResume, { port: 47900 })).toMatchObject({ ok: false, code: 'error' })
    expect(host.start).not.toHaveBeenCalled()
  })

  it('экспорт пишет файл; импорт читает, проверяет и запускает лобби', async () => {
    const { saves, files, host, call } = setup()
    saves.write(snap())
    expect(await call(IPC.savesExport)).toEqual({ ok: true, path: 'C:/out/kosek-bunker-save.json' })
    files.set('C:/in/save.json', files.get('C:/out/kosek-bunker-save.json')!)
    expect(await call(IPC.savesImport, { port: 47800 })).toMatchObject({ ok: true })
    expect(host.start).toHaveBeenCalledTimes(1)
  })

  it('импорт битого файла → понятная ошибка, без запуска', async () => {
    const { files, host, call } = setup()
    files.set('C:/in/save.json', '{мусор')
    expect(await call(IPC.savesImport, { port: 47800 })).toMatchObject({ ok: false, code: 'error' })
    expect(host.start).not.toHaveBeenCalled()
  })

  it('отмена диалогов и удаление сохранения', async () => {
    const { saves, call } = setup({ pickOpenPath: async () => undefined, pickSavePath: async () => undefined })
    saves.write(snap())
    expect(await call(IPC.savesExport)).toEqual({ ok: false, reason: 'cancelled' })
    expect(await call(IPC.savesImport, { port: 47800 })).toEqual({ ok: false, code: 'cancelled' })
    await call(IPC.savesDiscard)
    expect(saves.info()).toBeUndefined()
  })
})
