import type { GameSettings } from '@core/game/settings'

export interface HostAddress {
  address: string
  name: string
  virtual: boolean
  url: string
}

export interface HostInfo {
  name: string
  port: number
  /** Секрет для окна хоста: подтверждает, что оно — хост. */
  hostKey: string
  addresses: HostAddress[]
  primaryUrl: string
  /** QR-код основной ссылки (data:image/png). */
  qr: string
}

export type HostStartResult =
  | { ok: true; info: HostInfo }
  | { ok: false; code: 'portBusy' | 'alreadyRunning' | 'error'; message?: string; port?: number }

export interface Diagnostics {
  port: number
  listening: boolean
  addresses: (HostAddress & { reachable: boolean })[]
}

export interface DiscoveredLobbyInfo {
  name: string
  address: string
  port: number
  players: number
  phase: 'lobby' | 'game'
  protocol: number
  appVersion: string
}

export interface SaveInfo {
  name: string
  savedAt: number
  round: number
  phase: string
  players: number
}

export interface SettingsPreset {
  name: string
  settings: Partial<GameSettings>
}
