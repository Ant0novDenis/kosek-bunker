import type { ClientErrorReport } from '@shared/clientError'
import type { AppInfo, FirewallAllowResult, FirewallStatus, OpenLogsResult, UpdateCheckResult, UpdateInstallResult } from '@shared/ipc'
import type { Diagnostics, DiscoveredLobbyInfo, HostInfo, HostStartResult, SaveInfo, SettingsPreset } from '@shared/host'
import type { PackActionResult, PackExportFormat, PackImportResponse, PackList, PackSaveResult } from '@shared/packs'
import type { Pack } from '@core/pack/types'

/** API, которое preload выставляет в окно Electron. В браузере телефона его нет. */
export interface DesktopBridge {
  reportError(report: ClientErrorReport): void
  openLogsFolder(): Promise<OpenLogsResult>
  getAppInfo(): Promise<AppInfo>
  packs: PacksBridge
  host: HostBridge
  discovery: { list(): Promise<DiscoveredLobbyInfo[]> }
  saves: {
    info(): Promise<SaveInfo | undefined>
    resume(port: number): Promise<HostStartResult>
    discard(): Promise<void>
    exportFile(): Promise<PackActionResult<{ path: string }>>
    importFile(port: number): Promise<HostStartResult | { ok: false; code: 'cancelled' }>
  }
  firewall?: {
    status(): Promise<FirewallStatus>
    allow(): Promise<FirewallAllowResult>
  }
  updates?: {
    check(): Promise<UpdateCheckResult>
    install(): Promise<UpdateInstallResult>
    openRelease(url: string): Promise<{ ok: boolean }>
  }
  presets: {
    list(): Promise<SettingsPreset[]>
    save(preset: SettingsPreset): Promise<{ ok: boolean; message?: string }>
    remove(name: string): Promise<{ ok: boolean }>
  }
}

export interface HostBridge {
  start(opts: { name: string; port: number }): Promise<HostStartResult>
  stop(): Promise<void>
  info(): Promise<HostInfo | undefined>
  diagnostics(): Promise<Diagnostics | undefined>
}

export interface PacksBridge {
  list(): Promise<PackList>
  /** Без аргументов — диалог выбора файла; с токеном — повтор того же файла (например, с заменой). */
  importFile(retry?: { token: string; replace: boolean }): Promise<PackImportResponse | PackActionResult>
  exportPack(id: string, format: PackExportFormat): Promise<PackActionResult<{ path: string }>>
  duplicate(id: string): Promise<PackActionResult<{ id: string }>>
  remove(id: string): Promise<PackActionResult>
  removeBroken(file: string): Promise<PackActionResult>
  get(id: string): Promise<Pack | undefined>
  save(pack: Pack, previousId?: string): Promise<PackSaveResult | PackActionResult>
}

declare global {
  interface Window {
    bunker?: DesktopBridge
  }
}

export function getBridge(): DesktopBridge | undefined {
  return typeof window !== 'undefined' ? window.bunker : undefined
}
