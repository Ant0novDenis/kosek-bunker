import type { ClientErrorReport } from '@shared/clientError'
import type { AppInfo, OpenLogsResult } from '@shared/ipc'
import type { PackActionResult, PackExportFormat, PackImportResponse, PackList } from '@shared/packs'

/** API, которое preload выставляет в окно Electron. В браузере телефона его нет. */
export interface DesktopBridge {
  reportError(report: ClientErrorReport): void
  openLogsFolder(): Promise<OpenLogsResult>
  getAppInfo(): Promise<AppInfo>
  packs: PacksBridge
}

export interface PacksBridge {
  list(): Promise<PackList>
  /** Без аргументов — диалог выбора файла; с токеном — повтор того же файла (например, с заменой). */
  importFile(retry?: { token: string; replace: boolean }): Promise<PackImportResponse | PackActionResult>
  exportPack(id: string, format: PackExportFormat): Promise<PackActionResult<{ path: string }>>
  duplicate(id: string): Promise<PackActionResult<{ id: string }>>
  remove(id: string): Promise<PackActionResult>
  removeBroken(file: string): Promise<PackActionResult>
}

declare global {
  interface Window {
    bunker?: DesktopBridge
  }
}

export function getBridge(): DesktopBridge | undefined {
  return typeof window !== 'undefined' ? window.bunker : undefined
}
