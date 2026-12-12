import { create } from 'zustand'
import type { GameView } from '@core/game/view'
import type { ClientMessage, LobbyView, MemberRole, ServerMessage } from '@shared/protocol'
import { PROTOCOL_VERSION } from '@shared/protocol'
import type { StorageLike } from '../storage/localSettings'
import { GameConnection, type CloseReason, type ConnStatus, type WebSocketLike } from './connection'

export interface SessionError {
  code: string
  params?: Record<string, string | number>
  request?: string
  at: number
}

export interface SessionState {
  url?: string
  status: ConnStatus
  closeReason?: CloseReason
  retryInMs?: number
  isHostWindow: boolean
  screen: boolean
  lobby?: LobbyView
  game?: GameView
  you?: { memberId: string; role: MemberRole; isHost: boolean }
  /** serverNow − Date.now() при последнем сообщении: для таймеров. */
  serverOffset: number
  lastError?: SessionError
  connect(url: string, opts?: { hostKey?: string; screen?: boolean }): void
  disconnect(): void
  send(msg: ClientMessage): boolean
  clearError(): void
}

export interface SessionDeps {
  storage: StorageLike
  createSocket?: (url: string) => WebSocketLike
  now?: () => number
}

/** Ключ токена: у каждого хоста (адрес:порт) — свой. */
export const tokenKey = (url: string) => `kb.token.${new URL(url.replace(/^ws/, 'http')).host}`

export function createSessionStore(deps: SessionDeps) {
  const now = deps.now ?? Date.now
  let conn: GameConnection | undefined

  return create<SessionState>((set, get) => {
    const onMessage = (msg: ServerMessage) => {
      const url = get().url
      switch (msg.type) {
        case 'welcome':
          if (url && msg.token) safe(() => deps.storage.setItem(tokenKey(url), msg.token!))
          set({ serverOffset: msg.serverNow - now() })
          return
        case 'state': {
          const patch: Partial<SessionState> = { lobby: msg.lobby, serverOffset: msg.serverNow - now() }
          set({ ...patch, game: msg.game, you: msg.you })
          return
        }
        case 'error':
          set({ lastError: { code: msg.code, ...(msg.params ? { params: msg.params } : {}), ...(msg.request ? { request: msg.request } : {}), at: now() } })
          return
        case 'pong':
          set({ serverOffset: msg.serverNow - now() })
          return
        case 'kicked':
          if (url) safe(() => deps.storage.removeItem(tokenKey(url)))
          return
      }
    }

    return {
      status: 'idle',
      isHostWindow: false,
      screen: false,
      serverOffset: 0,

      connect(url, opts = {}) {
        conn?.close()
        set({ url, status: 'connecting', isHostWindow: !!opts.hostKey, screen: !!opts.screen, lobby: undefined, game: undefined, you: undefined, lastError: undefined, closeReason: undefined })
        const c = new GameConnection({
          url,
          hello: () => {
            const token = opts.screen ? null : safe(() => deps.storage.getItem(tokenKey(url)))
            return {
              type: 'hello',
              protocol: PROTOCOL_VERSION,
              ...(token ? { token } : {}),
              ...(opts.hostKey ? { hostKey: opts.hostKey } : {}),
              ...(opts.screen ? { screen: true } : {}),
            }
          },
          onMessage,
          onStatus: (status, info) => {
            if (conn !== c) return
            set({ status, closeReason: info?.reason, retryInMs: info?.retryInMs })
          },
          ...(deps.createSocket ? { createSocket: deps.createSocket } : {}),
          now,
        })
        conn = c
        c.connect()
      },

      disconnect() {
        const c = conn
        conn = undefined
        c?.close()
        set({ status: 'closed', closeReason: 'user', lobby: undefined, game: undefined, you: undefined })
      },

      send: (msg) => conn?.send(msg) ?? false,
      clearError: () => set({ lastError: undefined }),
    }
  })
}

function safe<T>(fn: () => T): T | null {
  try {
    return fn()
  } catch {
    return null
  }
}
