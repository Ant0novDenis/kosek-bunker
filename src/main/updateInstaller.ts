import type { UpdateInstallResult } from '@shared/ipc'

export interface Updater {
  checkForUpdates(): Promise<unknown>
  downloadUpdate(): Promise<unknown>
  quitAndInstall(): void
}

/**
 * «Скачать и установить»: только у установленной версии (у портативной — ссылка на релиз)
 * и не во время партии у хоста.
 */
export function createUpdateInstaller(deps: { portable: boolean; gameRunning: () => boolean; updater: () => Updater }) {
  return {
    async install(): Promise<UpdateInstallResult> {
      if (deps.portable) return { ok: false, reason: 'portable' }
      if (deps.gameRunning()) return { ok: false, reason: 'inGame' }
      try {
        const u = deps.updater()
        await u.checkForUpdates()
        await u.downloadUpdate()
        u.quitAndInstall()
        return { ok: true }
      } catch (e) {
        return { ok: false, reason: 'failed', message: e instanceof Error ? e.message : String(e) }
      }
    },
  }
}
