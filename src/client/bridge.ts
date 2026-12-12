import type { ClientErrorReport } from '@shared/clientError'
import type { AppInfo, OpenLogsResult } from '@shared/ipc'

/** API, которое preload выставляет в окно Electron. В браузере телефона его нет. */
export interface DesktopBridge {
  reportError(report: ClientErrorReport): void
  openLogsFolder(): Promise<OpenLogsResult>
  getAppInfo(): Promise<AppInfo>
}

declare global {
  interface Window {
    bunker?: DesktopBridge
  }
}

export function getBridge(): DesktopBridge | undefined {
  return typeof window !== 'undefined' ? window.bunker : undefined
}
