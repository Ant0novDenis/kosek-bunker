import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { gamePack } from '@core/game/testkit'
import { createLogger } from '@shared/log/logger'
import { PROTOCOL_VERSION } from '@shared/protocol'
import { createHostService, type HostService } from './hostService'

const staticDir = fileURLToPath(new URL('../../server/__fixtures__/static', import.meta.url))
const lines: string[] = []
const log = createLogger({ sink: { write: (l) => void lines.push(l) }, module: 't', minLevel: 'debug' })
const pack = gamePack()
const services: HostService[] = []
afterEach(async () => {
  while (services.length) await services.pop()!.stop()
})

function service() {
  const s = createHostService({
    log,
    staticDir,
    appVersion: '0.3.0',
    packs: { list: () => [{ id: 'gp' }], get: () => ({ pack, images: new Map() }) },
    addresses: () => [
      { name: 'vEthernet (WSL)', address: '172.24.16.1', netmask: '255.255.240.0', private: true, virtual: true },
      { name: 'Loopback-for-test', address: '127.0.0.1', netmask: '255.0.0.0', private: true, virtual: false },
    ],
    announce: false,
  })
  services.push(s)
  return s
}

describe('HostService', () => {
  it('запускает сервер: адреса, основная ссылка, QR, ключ хоста', async () => {
    const s = service()
    const r = await s.start({ name: 'Лобби', port: 0 })
    if (!r.ok) throw new Error(JSON.stringify(r))
    const { info } = r
    expect(info.port).toBeGreaterThan(0)
    expect(info.primaryUrl).toBe(`http://127.0.0.1:${info.port}`)
    expect(info.addresses.map((a) => a.address)).toEqual(['127.0.0.1', '172.24.16.1'])
    expect(info.qr.startsWith('data:image/png;base64,')).toBe(true)
    expect(info.hostKey.length).toBeGreaterThanOrEqual(16)
    expect(s.info()).toEqual(info)
  })

  it('окно хоста с ключом становится хостом лобби', async () => {
    const s = service()
    const r = await s.start({ name: 'Лобби', port: 0 })
    if (!r.ok) throw new Error()
    const ws = new WebSocket(`ws://127.0.0.1:${r.info.port}/ws`)
    const msgs: { type: string; you?: { isHost: boolean } }[] = []
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))))
    await new Promise((res) => ws.once('open', res))
    ws.send(JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION, hostKey: r.info.hostKey }))
    ws.send(JSON.stringify({ type: 'join', name: 'Хост', role: 'player' }))
    for (let i = 0; i < 100 && !msgs.some((m) => m.you?.isHost); i++) await new Promise((res) => setTimeout(res, 10))
    expect(msgs.some((m) => m.type === 'state' && m.you?.isHost)).toBe(true)
    ws.terminate()
  })

  it('повторный запуск → alreadyRunning; после stop можно снова', async () => {
    const s = service()
    expect((await s.start({ name: 'A', port: 0 })).ok).toBe(true)
    expect(await s.start({ name: 'B', port: 0 })).toMatchObject({ ok: false, code: 'alreadyRunning' })
    await s.stop()
    expect(s.info()).toBeUndefined()
    expect((await s.start({ name: 'C', port: 0 })).ok).toBe(true)
  })

  it('занятый порт → portBusy с номером порта и запись в лог', async () => {
    const blocker = createServer().listen(0, '0.0.0.0')
    await new Promise((r) => blocker.once('listening', r))
    const port = (blocker.address() as { port: number }).port
    try {
      expect(await service().start({ name: 'A', port })).toEqual({ ok: false, code: 'portBusy', port })
      expect(lines.some((l) => l.includes('portBusy') || l.includes('EADDRINUSE'))).toBe(true)
    } finally {
      await new Promise<void>((r) => blocker.close(() => r()))
    }
  })

  it('диагностика проверяет доступность по каждому адресу', async () => {
    const s = service()
    expect(await s.diagnostics()).toBeUndefined()
    const r = await s.start({ name: 'A', port: 0 })
    if (!r.ok) throw new Error()
    const d = (await s.diagnostics())!
    expect(d.listening).toBe(true)
    expect(d.addresses.find((a) => a.address === '127.0.0.1')!.reachable).toBe(true)
  })
})
