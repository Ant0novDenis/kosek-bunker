import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { gamePack } from '@core/game/testkit'
import { createLogger } from '@shared/log/logger'
import { PROTOCOL_VERSION } from '@shared/protocol'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createSaveStore, type SaveStore } from '../saves/saveStore'
import { createHostService, type HostService } from './hostService'

const staticDir = fileURLToPath(new URL('../../server/__fixtures__/static', import.meta.url))
const lines: string[] = []
const log = createLogger({ sink: { write: (l) => void lines.push(l) }, module: 't', minLevel: 'debug' })
const pack = gamePack()
const services: HostService[] = []
afterEach(async () => {
  while (services.length) await services.pop()!.stop()
})

function service(saves?: SaveStore) {
  const s = createHostService({
    ...(saves ? { saves } : {}),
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

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any

describe('HostService: сохранение и восстановление', () => {
  async function client(port: number, hello: Record<string, unknown>) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`)
    const msgs: Loose[] = []
    ws.on('message', (d) => msgs.push(JSON.parse(String(d))))
    await new Promise((res) => ws.once('open', res))
    ws.send(JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION, ...hello }))
    const waitFor = async (pred: (m: Loose) => boolean) => {
      for (let i = 0; i < 200; i++) {
        const m = msgs.find(pred)
        if (m) return m
        await new Promise((r) => setTimeout(r, 10))
      }
      throw new Error('timeout: ' + msgs.map((m) => m.type).join(','))
    }
    return { ws, msgs, waitFor, send: (m: unknown) => ws.send(JSON.stringify(m)) }
  }

  it('партия пишется на диск; после остановки хоста поднимается из снимка, игрок возвращается по токену', async () => {
    const saves = createSaveStore(mkdtempSync(join(tmpdir(), 'kb-hs-saves-')), log)
    const s1 = service(saves)
    const r = await s1.start({ name: 'Сохраняемое', port: 0 })
    if (!r.ok) throw new Error()
    const host = await client(r.info.port, { hostKey: r.info.hostKey })
    host.send({ type: 'join', name: 'Хост', role: 'player' })
    const players = []
    for (const n of ['A', 'B', 'C']) {
      const c = await client(r.info.port, {})
      c.send({ type: 'join', name: n, role: 'player' })
      players.push(c)
    }
    const a = players[0]!
    const welcomeA = await a.waitFor((m) => m.type === 'welcome' && m.memberId)
    host.send({ type: 'start' })
    const stateA = await a.waitFor((m) => m.type === 'state' && m.game)
    const handA = stateA.game.players.find((p: Loose) => p.id === welcomeA.memberId).cards
    expect(saves.info()).toMatchObject({ name: 'Сохраняемое', phase: 'intro', players: 4 })
    for (const c of [host, ...players]) c.ws.terminate()
    await s1.stop()

    const snapshot = saves.load()!
    const s2 = service(saves)
    const r2 = await s2.start({ name: snapshot.name, port: 0, restore: snapshot })
    if (!r2.ok) throw new Error()
    const back = await client(r2.info.port, { token: welcomeA.token })
    const st = await back.waitFor((m) => m.type === 'state' && m.game)
    expect(st.you.memberId).toBe(welcomeA.memberId)
    expect(st.game.players.find((p: Loose) => p.id === welcomeA.memberId).cards).toEqual(handA)
    back.ws.terminate()
  })
})
