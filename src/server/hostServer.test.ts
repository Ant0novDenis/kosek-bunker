import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import { gamePack } from '@core/game/testkit'
import { createLogger } from '@shared/log/logger'
import { MAX_MESSAGE_BYTES, PROTOCOL_VERSION, type ServerMessage } from '@shared/protocol'
import { startHostServer, type HostServer } from './hostServer'
import { Room } from './room'

const staticDir = fileURLToPath(new URL('./__fixtures__/static', import.meta.url))
const log = createLogger({ sink: { write: () => {} }, module: 't' })
let n = 0
const cleanups: (() => Promise<void> | void)[] = []
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!()
})

function newRoom() {
  const pack = gamePack()
  return new Room({
    name: 'Сетевой тест',
    hostKey: 'K',
    packs: { list: () => [{ id: 'gp' }], get: () => ({ pack, images: new Map() }) },
    log,
    now: () => Date.now(),
    setTimer: (ms, fn) => {
      const h = setTimeout(fn, ms)
      return () => clearTimeout(h)
    },
    random: Math.random,
    newId: () => `id${++n}`,
    newToken: () => `t${++n}`,
  })
}

async function start(extra: { heartbeatMs?: number } = {}) {
  const room = newRoom()
  const server = await startHostServer({ port: 0, staticDir, room, log, info: () => ({ name: 'Сетевой тест' }), ...extra })
  cleanups.push(() => server.close())
  return { room, server, base: `http://127.0.0.1:${server.port}` }
}

function client(server: HostServer, opts: WebSocket.ClientOptions = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, opts)
  const msgs: ServerMessage[] = []
  ws.on('message', (d) => msgs.push(JSON.parse(String(d))))
  cleanups.push(() => ws.terminate())
  const opened = new Promise<void>((r, j) => {
    ws.once('open', () => r())
    ws.once('error', j)
  })
  const closed = new Promise<number>((r) => ws.once('close', (code) => r(code)))
  const waitFor = async (pred: (m: ServerMessage) => boolean, ms = 2000) => {
    const t0 = Date.now()
    while (Date.now() - t0 < ms) {
      const m = msgs.find(pred)
      if (m) return m
      await new Promise((r) => setTimeout(r, 10))
    }
    throw new Error('timeout; got ' + JSON.stringify(msgs.map((m) => m.type)))
  }
  return { ws, msgs, opened, closed, waitFor }
}

describe('HTTP', () => {
  it('отдаёт index.html на / и на маршруты клиента (/screen), файлы — с типом', async () => {
    const { base } = await start()
    const root = await fetch(base + '/')
    expect(root.status).toBe(200)
    expect(root.headers.get('content-type')).toContain('text/html')
    expect(await root.text()).toContain('id="root"')
    expect(await (await fetch(base + '/screen')).text()).toContain('id="root"')
    const js = await fetch(base + '/assets/app.js')
    expect(js.headers.get('content-type')).toContain('javascript')
    expect((await fetch(base + '/assets/app.css')).headers.get('content-type')).toContain('text/css')
    expect((await fetch(base + '/manifest.webmanifest')).headers.get('content-type')).toBe('application/manifest+json')
  })

  it('нет файла → 404; выйти за папку нельзя', async () => {
    const { base } = await start()
    expect((await fetch(base + '/assets/missing.js')).status).toBe(404)
    for (const p of ['/..%2F..%2Fpackage.json', '/%2e%2e/%2e%2e/package.json', '/assets/..%5C..%5Chost.ts']) {
      const r = await fetch(base + p)
      expect(await r.text()).not.toContain('"name"')
      expect([200, 400, 404]).toContain(r.status)
    }
  })

  it('/health отвечает JSON с версией протокола', async () => {
    const { base } = await start()
    expect(await (await fetch(base + '/health')).json()).toEqual({ ok: true, protocol: PROTOCOL_VERSION, name: 'Сетевой тест' })
  })
})

describe('WebSocket', () => {
  it('hello → welcome и состояние', async () => {
    const { server } = await start()
    const c = client(server)
    await c.opened
    c.ws.send(JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION }))
    await c.waitFor((m) => m.type === 'welcome')
    await c.waitFor((m) => m.type === 'state')
  })

  it('не JSON → badMessage, соединение живо', async () => {
    const { server } = await start()
    const c = client(server)
    await c.opened
    c.ws.send('{ это не json')
    await c.waitFor((m) => m.type === 'error' && m.code === 'badMessage')
    c.ws.send(JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION }))
    await c.waitFor((m) => m.type === 'welcome')
  })

  it('слишком большое сообщение закрывает соединение (1009)', async () => {
    const { server } = await start()
    const c = client(server)
    await c.opened
    c.ws.send('x'.repeat(MAX_MESSAGE_BYTES + 10))
    expect(await c.closed).toBe(1009)
  })

  it('клиент, не отвечающий на ping, отключается и помечается отключённым', async () => {
    const { server } = await start({ heartbeatMs: 50 })
    const silent = client(server, { autoPong: false })
    await silent.opened
    silent.ws.send(JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION }))
    silent.ws.send(JSON.stringify({ type: 'join', name: 'Молчун', role: 'player' }))
    const watcher = client(server)
    await watcher.opened
    watcher.ws.send(JSON.stringify({ type: 'hello', protocol: PROTOCOL_VERSION }))
    await silent.closed
    await watcher.waitFor(
      (m) => m.type === 'state' && m.lobby.members.some((x) => x.name === 'Молчун' && !x.connected),
      3000,
    )
  })

  it('порт занят → ошибка EADDRINUSE', async () => {
    const blocker = createServer().listen(0, '0.0.0.0')
    await new Promise((r) => blocker.once('listening', r))
    cleanups.push(() => new Promise<void>((r) => blocker.close(() => r())))
    const port = (blocker.address() as { port: number }).port
    await expect(startHostServer({ port, staticDir, room: newRoom(), log })).rejects.toMatchObject({ code: 'EADDRINUSE' })
  })
})
