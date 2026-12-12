import { randomBytes, randomUUID } from 'node:crypto'
import QRCode from 'qrcode'
import type { PackBundle } from '@core/pack/archive'
import type { Diagnostics, HostAddress, HostInfo, HostStartResult } from '@shared/host'
import type { Logger } from '@shared/log/logger'
import { PROTOCOL_VERSION } from '@shared/protocol'
import { startAnnouncer, type Announcer } from '../../server/discovery'
import { startHostServer, type HostServer } from '../../server/hostServer'
import { broadcastFor, listIPv4, pickPrimary, type NetAddress } from '../../server/netinfo'
import { Room, type RoomSnapshot } from '../../server/room'
import type { SaveStore } from '../saves/saveStore'

export interface HostServiceDeps {
  log: Logger
  staticDir: string
  appVersion: string
  packs: { list(): { id: string }[]; get(id: string): PackBundle | undefined }
  /** Сетевые адреса (подменяется в тестах). */
  addresses?: () => NetAddress[]
  /** Объявлять лобби по UDP (в тестах выключено). */
  announce?: boolean
  /** Куда сохранять партию после каждого действия. */
  saves?: SaveStore
}

export interface HostService {
  start(opts: { name: string; port: number; restore?: RoomSnapshot }): Promise<HostStartResult>
  stop(): Promise<void>
  info(): HostInfo | undefined
  diagnostics(): Promise<Diagnostics | undefined>
  /** Комната запущенного лобби (для сохранения партии и т. п.). */
  room(): Room | undefined
}

interface Running {
  server: HostServer
  room: Room
  info: HostInfo
  announcer?: Announcer
}

export function createHostService(deps: HostServiceDeps): HostService {
  const log = deps.log.child('host')
  const getAddresses = deps.addresses ?? (() => listIPv4())
  let running: Running | undefined
  let starting = false

  return {
    async start({ name, port, restore }) {
      if (running || starting) return { ok: false, code: 'alreadyRunning' }
      starting = true
      try {
        const hostKey = randomBytes(24).toString('base64url')
        const room = new Room(
          {
            name,
            hostKey,
            packs: deps.packs,
            log: deps.log,
            now: () => Date.now(),
            setTimer: (ms, fn) => {
              const h = setTimeout(fn, ms)
              return () => clearTimeout(h)
            },
            random: Math.random,
            newId: () => randomUUID().slice(0, 8),
            newToken: () => randomBytes(24).toString('base64url'),
          },
          restore,
        )
        const saves = deps.saves
        if (saves) {
          room.onSnapshot = (snap) => {
            try {
              if (snap) saves.write(snap)
              else saves.clear()
            } catch (e) {
              log.error('не удалось записать сохранение партии', { err: e })
            }
          }
        }
        let server: HostServer
        try {
          server = await startHostServer({
            port,
            staticDir: deps.staticDir,
            room,
            log: deps.log,
            info: () => ({ name, appVersion: deps.appVersion }),
          })
        } catch (e) {
          const code = (e as { code?: string }).code
          if (code === 'EADDRINUSE') {
            log.warn('portBusy: порт занят другой программой', { port, err: e })
            return { ok: false, code: 'portBusy', port }
          }
          log.error('не удалось запустить сервер', { port, err: e })
          return { ok: false, code: 'error', message: e instanceof Error ? e.message : String(e) }
        }

        const list = getAddresses()
        const primary = pickPrimary(list)
        const ordered = primary ? [primary, ...list.filter((a) => a !== primary)] : list
        const addresses: HostAddress[] = ordered.map((a) => ({
          address: a.address,
          name: a.name,
          virtual: a.virtual,
          url: `http://${a.address}:${server.port}`,
        }))
        const primaryUrl = addresses[0]?.url ?? `http://localhost:${server.port}`
        const qr = await QRCode.toDataURL(primaryUrl, { margin: 1, width: 320, errorCorrectionLevel: 'M' })
        const info: HostInfo = { name, port: server.port, hostKey, addresses, primaryUrl, qr }

        let announcer: Announcer | undefined
        if (deps.announce !== false) {
          try {
            announcer = await startAnnouncer({
              log: deps.log,
              info: () => ({
                name,
                port: server.port,
                protocol: PROTOCOL_VERSION,
                appVersion: deps.appVersion,
                ...room.summary(),
              }),
              targets: () => [
                ...new Set([
                  ...getAddresses()
                    .filter((a) => !a.virtual)
                    .map((a) => broadcastFor(a.address, a.netmask)),
                  '255.255.255.255',
                ]),
              ],
            })
          } catch (e) {
            log.warn(
              'объявление лобби в сети недоступно (автопоиск не сработает, вход по адресу — работает)',
              { err: e },
            )
          }
        }
        running = { server, room, info, ...(announcer ? { announcer } : {}) }
        log.info('лобби запущено', {
          name,
          port: server.port,
          primaryUrl,
          addresses: addresses.map((a) => a.address),
        })
        return { ok: true, info }
      } finally {
        starting = false
      }
    },

    async stop() {
      const r = running
      running = undefined
      if (!r) return
      await r.announcer?.stop()
      await r.server.close()
      log.info('лобби остановлено', { port: r.info.port })
    },

    info: () => running?.info,
    room: () => running?.room,

    async diagnostics() {
      const r = running
      if (!r) return undefined
      const addresses = await Promise.all(
        r.info.addresses.map(async (a) => {
          const reachable = await fetch(`${a.url}/health`, { signal: AbortSignal.timeout(1500) })
            .then((res) => res.ok)
            .catch(() => false)
          return { ...a, reachable }
        }),
      )
      log.info('диагностика сети', {
        port: r.info.port,
        addresses: addresses.map((a) => ({ address: a.address, reachable: a.reachable })),
      })
      return { port: r.info.port, listening: true, addresses }
    },
  }
}
