import { createSetting, type StorageLike } from './localSettings'

function storage(): StorageLike {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    /* недоступно */
  }
  const mem = new Map<string, string>()
  return { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) }
}

const isString = (v: unknown): v is string => typeof v === 'string'

/** Последний введённый ник — подставляется в любом лобби. */
export const lastNick = createSetting(storage(), 'kb.lastNick', '', isString)
export const lastAddress = createSetting(storage(), 'kb.lastAddress', '', isString)
/** Проверять обновления при запуске приложения. */
export const checkUpdatesOnStart = createSetting(storage(), 'kb.checkUpdates', true, (v: unknown): v is boolean => typeof v === 'boolean')
export const lastLobbyName = createSetting(storage(), 'kb.lastLobbyName', '', isString)
