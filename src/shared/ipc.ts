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
  packsGet: 'kb:packs:get',
  packsSave: 'kb:packs:save',
  hostStart: 'kb:host:start',
  hostStop: 'kb:host:stop',
  hostInfo: 'kb:host:info',
  hostDiagnostics: 'kb:host:diagnostics',
  discoveryList: 'kb:discovery:list',
  presetsList: 'kb:presets:list',
  presetsSave: 'kb:presets:save',
  presetsRemove: 'kb:presets:remove',
  savesInfo: 'kb:saves:info',
  savesResume: 'kb:saves:resume',
  savesDiscard: 'kb:saves:discard',
  savesExport: 'kb:saves:export',
  savesImport: 'kb:saves:import',
} as const

export interface AppInfo {
  version: string
  platform: string
  logsDir: string
}

export type OpenLogsResult = { ok: true } | { ok: false; reason: string }
