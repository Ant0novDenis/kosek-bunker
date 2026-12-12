import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type AppInfo, type OpenLogsResult } from '@shared/ipc'
import type { ClientErrorReport } from '@shared/clientError'

// Минимальный мост: окно не получает доступа к Node, только к этим трём функциям.
contextBridge.exposeInMainWorld('bunker', {
  reportError: (report: ClientErrorReport) => ipcRenderer.send(IPC.reportError, report),
  openLogsFolder: (): Promise<OpenLogsResult> => ipcRenderer.invoke(IPC.openLogsFolder),
  getAppInfo: (): Promise<AppInfo> => ipcRenderer.invoke(IPC.appInfo),
})
