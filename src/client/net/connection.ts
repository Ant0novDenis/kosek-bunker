import type { ClientMessage, ServerMessage } from '@shared/protocol'

export type ConnStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'failed' | 'closed'
export type CloseReason = 'kicked' | 'protocol' | 'replaced' | 'user'

export interface WebSocketLike {
  readyState: number
  send(data: string): void
  close(code?: number, reason?: string): void
  onopen: ((ev: unknown) => void) | null
  onclose: ((ev: { code: number; reason?: string }) => void) | null
  onmessage: ((ev: { data: unknown }) => void) | null
  onerror: ((ev: unknown) => void) | null
}

export interface ConnectionOptions {
  url: string
  /** Приветствие при каждом подключении (берёт актуальный токен). */
  hello: () => Extract<ClientMessage, { type: 'hello' }>
  onMessage: (msg: ServerMessage) => void
  onStatus: (status: ConnStatus, info?: { attempt?: number; retryInMs?: number; reason?: CloseReason }) => void
  createSocket?: (url: string) => WebSocketLike
  now?: () => number
  pingMs?: number
  /** Нет сообщений дольше — соединение считается мёртвым. */
  deadAfterMs?: number
  /** Сколько всего пытаться переподключиться. */
  giveUpAfterMs?: number
  /** Соединение не открылось за это время — бросаем и пробуем снова. */
  connectTimeoutMs?: number
}

const CLOSE_REASONS: Record<number, CloseReason> = { 4000: 'protocol', 4001: 'kicked', 4002: 'replaced' }

/** WebSocket с переподключением (1, 2, 4… не реже раза в 10 с, до 15 минут) и пульсом. */
export class GameConnection {
  private ws?: WebSocketLike
  private attempt = 0
  private failingSince?: number
  private lastMessageAt = 0
  private retryTimer?: ReturnType<typeof setTimeout>
  private pingTimer?: ReturnType<typeof setInterval>
  private openTimer?: ReturnType<typeof setTimeout>
  private stopped = false

  constructor(readonly opts: ConnectionOptions) {}

  private now() {
    return (this.opts.now ?? Date.now)()
  }

  connect(): void {
    this.stopped = false
    this.open()
  }

  private open() {
    this.opts.onStatus(this.attempt === 0 ? 'connecting' : 'reconnecting', { attempt: this.attempt })
    let ws: WebSocketLike
    try {
      ws = this.opts.createSocket ? this.opts.createSocket(this.opts.url) : (new WebSocket(this.opts.url) as unknown as WebSocketLike)
    } catch {
      this.scheduleRetry()
      return
    }
    this.ws = ws
    this.openTimer = setTimeout(() => {
      if (this.ws !== ws || ws.readyState === 1) return
      // Соединение повисло (не открылось и не закрылось) — бросаем его.
      delete this.ws
      ws.onclose = null
      try {
        ws.close(4901, 'connect timeout')
      } catch {
        /* уже закрыто */
      }
      if (!this.stopped) this.scheduleRetry()
    }, this.opts.connectTimeoutMs ?? 5000)
    ws.onopen = () => {
      if (this.ws !== ws) return
      clearTimeout(this.openTimer)
      this.attempt = 0
      delete this.failingSince
      this.lastMessageAt = this.now()
      ws.send(JSON.stringify(this.opts.hello()))
      this.startPing()
      this.opts.onStatus('open')
    }
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return
      this.lastMessageAt = this.now()
      let msg: ServerMessage
      try {
        msg = JSON.parse(String(ev.data)) as ServerMessage
      } catch {
        return
      }
      this.opts.onMessage(msg)
    }
    ws.onerror = () => {}
    ws.onclose = (ev) => {
      if (this.ws !== ws) return
      clearTimeout(this.openTimer)
      this.stopPing()
      delete this.ws
      if (this.stopped) return
      const reason = CLOSE_REASONS[ev.code]
      if (reason) {
        this.stopped = true
        this.opts.onStatus('closed', { reason })
        return
      }
      this.scheduleRetry()
    }
  }

  private scheduleRetry() {
    const now = this.now()
    this.failingSince ??= now
    if (now - this.failingSince >= (this.opts.giveUpAfterMs ?? 15 * 60_000)) {
      this.stopped = true
      this.opts.onStatus('failed')
      return
    }
    const retryInMs = Math.min(10_000, 1000 * 2 ** this.attempt)
    this.attempt++
    this.opts.onStatus('reconnecting', { attempt: this.attempt, retryInMs })
    this.retryTimer = setTimeout(() => {
      delete this.retryTimer
      if (!this.stopped) this.open()
    }, retryInMs)
  }

  private startPing() {
    this.stopPing()
    const pingMs = this.opts.pingMs ?? 5000
    const deadAfter = this.opts.deadAfterMs ?? 15_000
    this.pingTimer = setInterval(() => {
      const ws = this.ws
      if (!ws) return
      if (this.now() - this.lastMessageAt >= deadAfter) {
        ws.close(4900, 'heartbeat timeout')
        // У браузера close() асинхронен — не ждём события, переподключаемся сразу.
        if (this.ws === ws) ws.onclose?.({ code: 4900 })
        return
      }
      ws.send(JSON.stringify({ type: 'ping' }))
    }, pingMs)
  }

  private stopPing() {
    if (this.pingTimer) clearInterval(this.pingTimer)
    delete this.pingTimer
  }

  send(msg: ClientMessage): boolean {
    const ws = this.ws
    if (!ws || ws.readyState !== 1) return false
    ws.send(JSON.stringify(msg))
    return true
  }

  close(): void {
    this.stopped = true
    if (this.retryTimer) clearTimeout(this.retryTimer)
    clearTimeout(this.openTimer)
    this.stopPing()
    const ws = this.ws
    delete this.ws
    ws?.close(1000, 'bye')
    this.opts.onStatus('closed', { reason: 'user' })
  }
}
