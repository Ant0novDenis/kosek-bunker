import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type AppInfo, type FirewallAllowResult, type FirewallStatus, type OpenLogsResult, type UpdateCheckResult, type UpdateInstallResult } from '@shared/ipc'
import type { ClientErrorReport } from '@shared/clientError'

// Минимальный мост: окно не получает доступа к Node — только к этим функциям.
contextBridge.exposeInMainWorld('bunker', {
  reportError: (report: ClientErrorReport) => ipcRenderer.send(IPC.reportError, report),
  openLogsFolder: (): Promise<OpenLogsResult> => ipcRenderer.invoke(IPC.openLogsFolder),
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke(IPC.appInfo),
  packs: {
    list: () => ipcRenderer.invoke(IPC.packsList),
    importFile: (retry?: { token: string; replace: boolean }) => ipcRenderer.invoke(IPC.packsImport, retry),
    exportPack: (id: string, format: 'xml' | 'archive') => ipcRenderer.invoke(IPC.packsExport, { id, format }),
    duplicate: (id: string) => ipcRenderer.invoke(IPC.packsDuplicate, id),
    remove: (id: string) => ipcRenderer.invoke(IPC.packsRemove, id),
    removeBroken: (file: string) => ipcRenderer.invoke(IPC.packsRemoveBroken, file),
    get: (id: string) => ipcRenderer.invoke(IPC.packsGet, id),
    save: (pack: unknown, previousId?: string) => ipcRenderer.invoke(IPC.packsSave, { pack, ...(previousId ? { previousId } : {}) }),
  },
  host: {
    start: (opts: { name: string; port: number }) => ipcRenderer.invoke(IPC.hostStart, opts),
    stop: () => ipcRenderer.invoke(IPC.hostStop),
    info: () => ipcRenderer.invoke(IPC.hostInfo),
    diagnostics: () => ipcRenderer.invoke(IPC.hostDiagnostics),
  },
  discovery: { list: () => ipcRenderer.invoke(IPC.discoveryList) },
  saves: {
    info: () => ipcRenderer.invoke(IPC.savesInfo),
    resume: (port: number) => ipcRenderer.invoke(IPC.savesResume, { port }),
    discard: () => ipcRenderer.invoke(IPC.savesDiscard),
    exportFile: () => ipcRenderer.invoke(IPC.savesExport),
    importFile: (port: number) => ipcRenderer.invoke(IPC.savesImport, { port }),
  },
  firewall: {
    status: (): Promise<FirewallStatus> => ipcRenderer.invoke(IPC.firewallStatus),
    allow: (): Promise<FirewallAllowResult> => ipcRenderer.invoke(IPC.firewallAllow),
  },
  updates: {
    check: (): Promise<UpdateCheckResult> => ipcRenderer.invoke(IPC.updateCheck),
    install: (): Promise<UpdateInstallResult> => ipcRenderer.invoke(IPC.updateInstall),
    openRelease: (url: string): Promise<{ ok: boolean }> => ipcRenderer.invoke(IPC.openExternal, url),
  },
  presets: {
    list: () => ipcRenderer.invoke(IPC.presetsList),
    save: (preset: unknown) => ipcRenderer.invoke(IPC.presetsSave, preset),
    remove: (name: string) => ipcRenderer.invoke(IPC.presetsRemove, name),
  },
})
