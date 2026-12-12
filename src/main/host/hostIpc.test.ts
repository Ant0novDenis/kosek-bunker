import { describe, expect, it, vi } from 'vitest'
import { IPC } from '@shared/ipc'
import { createLogger } from '@shared/log/logger'
import { registerHostIpc } from './hostIpc'

function setup() {
  const handlers = new Map<string, (...a: unknown[]) => unknown>()
  const host = { start: vi.fn(async () => ({ ok: true })), stop: vi.fn(), info: vi.fn(), diagnostics: vi.fn(), room: vi.fn() }
  const presets = { list: vi.fn(() => []), save: vi.fn(), remove: vi.fn() }
  registerHostIpc({
    handle: (c, f) => void handlers.set(c, f),
    host: host as never,
    presets,
    discovered: () => [{ name: 'L', address: '1.2.3.4', port: 47800, players: 3, phase: 'lobby', protocol: 1, appVersion: 'x' }],
    log: createLogger({ sink: { write: () => {} }, module: 't' }),
  })
  const call = (c: string, ...a: unknown[]) => Promise.resolve(handlers.get(c)!({}, ...a))
  return { host, presets, call }
}

describe('registerHostIpc', () => {
  it('проверяет аргументы запуска', async () => {
    const { host, call } = setup()
    expect(await call(IPC.hostStart, { name: '', port: 80 })).toMatchObject({ ok: false })
    expect(host.start).not.toHaveBeenCalled()
    await call(IPC.hostStart, { name: ' Лобби ', port: 47800 })
    expect(host.start).toHaveBeenCalledWith({ name: 'Лобби', port: 47800 })
  })
  it('список найденных лобби и пресеты', async () => {
    const { presets, call } = setup()
    expect(await call(IPC.discoveryList)).toHaveLength(1)
    expect(await call(IPC.presetsSave, { name: 'P', settings: { votingMode: 'open' } })).toEqual({ ok: true })
    presets.save.mockImplementationOnce(() => {
      throw new Error('invalid preset')
    })
    expect(await call(IPC.presetsSave, { name: 'P', settings: {} })).toEqual({ ok: false, message: 'invalid preset' })
    expect(await call(IPC.presetsSave, 'мусор')).toMatchObject({ ok: false })
    expect(await call(IPC.presetsRemove, 42)).toEqual({ ok: false })
  })
})
