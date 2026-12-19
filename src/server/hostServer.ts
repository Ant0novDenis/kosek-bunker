import { randomUUID } from 'node:crypto'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { WebSocketServer, type WebSocket } from 'ws'
import type { Logger } from '@shared/log/logger'
import { MAX_MESSAGE_BYTES, PROTOCOL_VERSION } from '@shared/protocol'
import type { Room } from './room'

export interface HostServerOptions {
  port: number
  /** Папка собранного веб-клиента (out/renderer). */
  staticDir: string
  room: Room
  log: Logger
  heartbeatMs?: number
  /** Для /health: имя лобби и версия. */
  info?: () => Record<string, unknown>
}

export interface HostServer {
  port: number
  close(): Promise<void>
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
}

/** HTTP (веб-клиент для телефонов) + WebSocket /ws. Ошибка EADDRINUSE → исключение с code. */
export async function startHostServer(opts: HostServerOptions): Promise<HostServer> {
  const log = opts.log.child('net')
  const root = resolve(opts.staticDir)

  const serveStatic = (req: IncomingMessage, res: ServerResponse) => {
    let pathname: string
    try {
      pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname)
    } catch {
      res.writeHead(400).end()
      return
    }
    if (pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
      res.end(JSON.stringify({ ok: true, protocol: PROTOCOL_VERSION, ...opts.info?.() }))
      return
    }
    const rel = normalize(pathname).replace(/^([/\\])+/, '')
    let file = resolve(join(root, rel))
    if (file !== root && !file.startsWith(root + sep)) {
      res.writeHead(404).end()
      return
    }
    const ext = extname(file).toLowerCase()
    const isFile = existsSync(file) && statSync(file).isFile()
    if (!isFile) {
      // Маршруты клиента (/, /screen, /join…) → index.html; отсутствующий файл с расширением → 404.
      if (ext) {
        res.writeHead(404).end()
        return
      }
      file = join(root, 'index.html')
    }
    const type = TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream'
    res.writeHead(200, {
      'content-type': type,
      'cache-control': file.endsWith('index.html') ? 'no-cache' : 'public, max-age=3600',
      'x-content-type-options': 'nosniff',
    })
    createReadStream(file)
      .on('error', (e) => {
        log.warn('ошибка чтения статического файла', { file, err: e })
        res.destroy()
      })
      .pipe(res)
  }

  const http = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405).end()
      return
    }
    serveStatic(req, res)
  })

  const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MESSAGE_BYTES })
  // ws пересылает сюда ошибки HTTP-сервера (например, EADDRINUSE) — без слушателя они стали бы необработанными.
  wss.on('error', (e) => log.debug('WebSocketServer: ошибка', { err: e }))
  const alive = new WeakMap<WebSocket, boolean>()

  wss.on('connection', (ws, req) => {
    const id = randomUUID()
    const label = `${req.socket.remoteAddress ?? '?'} ${String(req.headers['user-agent'] ?? '').slice(0, 80)}`
    alive.set(ws, true)
    ws.on('pong', () => alive.set(ws, true))
    opts.room.connect({
      id,
      label,
      send: (msg) => {
        if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg))
      },
      close: (code, reason) => ws.close(code, reason),
    })
    ws.on('message', (data, isBinary) => {
      let parsed: unknown = null
      if (!isBinary) {
        try {
          parsed = JSON.parse(String(data))
        } catch {
          parsed = null
        }
      }
      opts.room.receive(id, parsed)
    })
    ws.on('close', (code) => {
      log.debug('WebSocket закрыт', { conn: id, code })
      opts.room.disconnect(id)
    })
    ws.on('error', (e) => log.warn('ошибка WebSocket', { conn: id, err: e }))
  })

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (alive.get(ws) === false) {
        log.info('клиент не отвечает на ping — соединение разорвано')
        ws.terminate()
        continue
      }
      alive.set(ws, false)
      ws.ping()
    }
  }, opts.heartbeatMs ?? 5000)

  await new Promise<void>((resolveListen, reject) => {
    http.once('error', reject)
    http.listen(opts.port, '0.0.0.0', () => {
      http.off('error', reject)
      resolveListen()
    })
  }).catch((e) => {
    clearInterval(heartbeat)
    wss.close()
    throw e
  })
  http.on('error', (e) => log.error('ошибка HTTP-сервера', { err: e }))
  const port = (http.address() as { port: number }).port
  log.info('сервер запущен', { port })

  return {
    port,
    close: async () => {
      clearInterval(heartbeat)
      for (const ws of wss.clients) ws.terminate()
      await new Promise<void>((r) => wss.close(() => r()))
      await new Promise<void>((r) => http.close(() => r()))
      log.info('сервер остановлен', { port })
    },
  }
}
