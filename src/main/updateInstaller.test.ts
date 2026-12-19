import { describe, expect, it, vi } from 'vitest'
import { createUpdateInstaller } from './updateInstaller'

const fakeUpdater = () => ({ checkForUpdates: vi.fn(async () => ({})), downloadUpdate: vi.fn(async () => []), quitAndInstall: vi.fn() })

describe('установка обновления', () => {
  it('установленная версия: проверить → скачать → перезапуститься с установкой', async () => {
    const u = fakeUpdater()
    const inst = createUpdateInstaller({ portable: false, gameRunning: () => false, updater: () => u })
    expect(await inst.install()).toEqual({ ok: true })
    expect(u.checkForUpdates).toHaveBeenCalled()
    expect(u.downloadUpdate).toHaveBeenCalled()
    expect(u.quitAndInstall).toHaveBeenCalled()
  })

  it('портативная версия и идущая партия — не устанавливаем', async () => {
    const u = fakeUpdater()
    expect(await createUpdateInstaller({ portable: true, gameRunning: () => false, updater: () => u }).install()).toEqual({ ok: false, reason: 'portable' })
    expect(await createUpdateInstaller({ portable: false, gameRunning: () => true, updater: () => u }).install()).toEqual({ ok: false, reason: 'inGame' })
    expect(u.downloadUpdate).not.toHaveBeenCalled()
  })

  it('ошибка скачивания — понятный результат, без перезапуска', async () => {
    const u = fakeUpdater()
    u.downloadUpdate.mockRejectedValue(new Error('net::ERR_INTERNET_DISCONNECTED'))
    const r = await createUpdateInstaller({ portable: false, gameRunning: () => false, updater: () => u }).install()
    expect(r).toEqual({ ok: false, reason: 'failed', message: 'net::ERR_INTERNET_DISCONNECTED' })
    expect(u.quitAndInstall).not.toHaveBeenCalled()
  })
})
