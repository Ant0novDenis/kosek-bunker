import { useStore } from 'zustand'
import { createSessionStore, type SessionState } from './session'
import type { StorageLike } from '../storage/localSettings'

function browserStorage(): StorageLike {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    /* приватный режим */
  }
  const mem = new Map<string, string>()
  return { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) }
}

let store = createSessionStore({ storage: browserStorage() })

export const getSession = () => store
/** Для тестов: подменить стор сессии. */
export function setSessionStore(s: typeof store) {
  store = s
}
export function useSession<T>(selector: (s: SessionState) => T): T {
  return useStore(store, selector)
}

/** Адрес WebSocket для веб-клиента, загруженного с хоста. */
export function sameOriginWsUrl(loc: { protocol: string; host: string } = location): string {
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/ws`
}

/** «192.168.1.5», «192.168.1.5:47900», «http://…» → ws://…/ws */
export function wsUrlFromAddress(input: string, defaultPort = 47800): string | undefined {
  const s = input.trim().replace(/^(https?|wss?):\/\//, '').replace(/\/.*$/, '')
  const m = /^([A-Za-z0-9.-]+|\[[0-9a-fA-F:]+\])(?::(\d{1,5}))?$/.exec(s)
  if (!m) return undefined
  const port = m[2] ? Number(m[2]) : defaultPort
  if (port < 1 || port > 65535) return undefined
  return `ws://${m[1]}:${port}/ws`
}
