/** Каналы IPC между окном Electron и главным процессом. */
export const IPC = {
  reportError: 'kb:report-error',
  openLogsFolder: 'kb:open-logs-folder',
  appInfo: 'kb:app-info',
  packsList: 'kb:packs:list',
  packsImport: 'kb:packs:import',
  packsExport: 'kb:packs:export',
  packsDuplicate: 'kb:packs:duplicate',
  packsRemove: 'kb:packs:remove',
  packsRemoveBroken: 'kb:packs:remove-broken',
} as const

export interface AppInfo {
  version: string
  platform: string
  logsDir: string
}

export type OpenLogsResult = { ok: true } | { ok: false; reason: string }
