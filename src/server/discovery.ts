import { createSocket, type Socket } from 'node:dgram'
import { z } from 'zod'
import type { Logger } from '@shared/log/logger'

export const DISCOVERY_PORT = 47801
const APP_TAG = 'kosek-bunker'
const MAX_PACKET = 1024

/** Что хост сообщает о лобби в сеть. */
export interface Announcement {
  name: string
  port: number
  players: number
  phase: 'lobby' | 'game'
  protocol: number
  appVersion: string
}

export interface DiscoveredLobby extends Announcement {
  address: string
  /** Когда слышали последний раз (мс). */
  seenAt: number
}

const PacketSchema = z.object({
  app: z.literal(APP_TAG),
  v: z.literal(1),
  name: z.string().max(200),
  port: z.number().int().min(1).max(65535),
  players: z.number().int().min(0).max(100),
  phase: z.enum(['lobby', 'game']),
  protocol: z.number().int(),
  appVersion: z.string().max(32),
})

export function encodeAnnouncement(a: Announcement): Uint8Array {
  const name = [...a.name].slice(0, 60).join('')
  const packet = { app: APP_TAG, v: 1, ...a, name }
  return new TextEncoder().encode(JSON.stringify(packet))
}

/** Чужие пакеты и мусор → undefined. */
export function decodeAnnouncement(data: Uint8Array): Announcement | undefined {
  if (data.length > MAX_PACKET) return undefined
  try {
    const parsed = PacketSchema.safeParse(JSON.parse(new TextDecoder().decode(data)))
    if (!parsed.success) return undefined
    const { app: _app, v: _v, ...a } = parsed.data
    return a
  } catch {
    return undefined
  }
}

/** Список найденных лобби: обновляется пакетами, устаревшие (не слышно дольше ttl) убираются. */
export class DiscoveryList {
  private readonly items = new Map<string, DiscoveredLobby>()
  constructor(private readonly ttlMs = 4000) {}

  update(address: string, a: Announcement, now: number): void {
    this.items.set(`${address}:${a.port}`, { ...a, address, seenAt: now })
  }

  list(now: number): DiscoveredLobby[] {
    for (const [key, item] of this.items) if (now - item.seenAt > this.ttlMs) this.items.delete(key)
    return [...this.items.values()].sort((x, y) => x.address.localeCompare(y.address, undefined, { numeric: true }) || x.port - y.port)
  }
}

export interface Announcer {
  stop(): Promise<void>
}

function bindSocket(port: number | undefined, log: Logger, onMessage?: (msg: Buffer, from: string) => void): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const sock = createSocket({ type: 'udp4', reuseAddr: true })
    sock.once('error', reject)
    if (onMessage) sock.on('message', (msg, rinfo) => onMessage(msg, rinfo.address))
    const onBound = () => {
      sock.off('error', reject)
      sock.on('error', (e) => log.warn('ошибка UDP-сокета', { err: e }))
      try {
        sock.setBroadcast(true)
      } catch (e) {
        log.warn('широковещание недоступно', { err: e })
      }
      resolve(sock)
    }
    if (port === undefined) sock.bind(onBound)
    else sock.bind(port, onBound)
  })
}

const closeSocket = (s: Socket) => new Promise<void>((r) => s.close(() => r()))

/** Рассылка объявления раз в intervalMs на указанные адреса. */
export async function startAnnouncer(opts: {
  info: () => Announcement
  targets: () => string[]
  port?: number
  intervalMs?: number
  log: Logger
}): Promise<Announcer> {
  const log = opts.log.child('discovery')
  const sock = await bindSocket(undefined, log)
  const port = opts.port ?? DISCOVERY_PORT
  let failures = 0
  const tick = () => {
    const data = encodeAnnouncement(opts.info())
    for (const target of opts.targets()) {
      sock.send(data, port, target, (err) => {
        if (err && failures++ < 5) log.debug('не удалось отправить объявление', { target, err })
      })
    }
  }
  tick()
  const timer = setInterval(tick, opts.intervalMs ?? 1000)
  return {
    stop: async () => {
      clearInterval(timer)
      await closeSocket(sock)
    },
  }
}

export interface Listener {
  port: number
  stop(): Promise<void>
}

/** Приём объявлений. port 0 — случайный (для тестов). */
export async function startListener(opts: {
  port?: number
  onAnnouncement: (from: string, a: Announcement) => void
  log: Logger
}): Promise<Listener> {
  const log = opts.log.child('discovery')
  const sock = await bindSocket(opts.port ?? DISCOVERY_PORT, log, (msg, from) => {
    const a = decodeAnnouncement(new Uint8Array(msg))
    if (a) opts.onAnnouncement(from, a)
  })
  return { port: sock.address().port, stop: () => closeSocket(sock) }
}
