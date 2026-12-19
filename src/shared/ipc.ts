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
  firewallStatus: 'kb:firewall:status',
  firewallAllow: 'kb:firewall:allow',
  updateCheck: 'kb:update:check',
  updateInstall: 'kb:update:install',
  openExternal: 'kb:open-external',
} as const

export interface AppInfo {
  version: string
  platform: string
  logsDir: string
  /** Портативная сборка (или запуск из исходников): обновление — только ссылкой на релиз. */
  portable?: boolean
}

export type OpenLogsResult = { ok: true } | { ok: false; reason: string }

export interface FirewallStatus {
  /** Есть ли брандмауэр Windows, которым умеем управлять. */
  supported: boolean
  /** Правила для портов игры уже есть. */
  allowed: boolean
}

export type FirewallAllowResult = { ok: true; allowed: true } | { ok: false; reason: 'unsupported' | 'denied' | 'notApplied' }

export type UpdateCheckResult =
  | { status: 'upToDate'; current: string }
  | { status: 'available'; current: string; latest: string; notes: string; url: string }
  | { status: 'failed'; reason: 'offline' | 'noReleases' | 'rateLimited' | 'badResponse' }

/** Установка обновления: только у установленной версии и не во время партии. */
export type UpdateInstallResult = { ok: true } | { ok: false; reason: 'portable' | 'inGame' | 'failed'; message?: string }
