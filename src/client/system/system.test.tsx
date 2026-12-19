// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { DesktopBridge } from '../bridge'
import { initI18n } from '../i18n'
import { FirewallPanel } from './FirewallPanel'
import { UpdateBanner, UpdatePanel, resetStartupCheck } from './UpdatePanel'

let bridge: {
  firewall: { status: ReturnType<typeof vi.fn>; allow: ReturnType<typeof vi.fn> }
  updates: { check: ReturnType<typeof vi.fn>; install: ReturnType<typeof vi.fn>; openRelease: ReturnType<typeof vi.fn> }
  getAppInfo: ReturnType<typeof vi.fn>
}
const available = { status: 'available', current: '0.9.5', latest: '1.0.0', notes: '- Установщик', url: 'https://github.com/a/b/releases/tag/v1.0.0' }

beforeEach(async () => {
  await initI18n('ru')
  localStorage.clear()
  resetStartupCheck()
  bridge = {
    firewall: { status: vi.fn(async () => ({ supported: true, allowed: false })), allow: vi.fn(async () => ({ ok: true, allowed: true })) },
    updates: { check: vi.fn(async () => available), install: vi.fn(async () => ({ ok: true })), openRelease: vi.fn(async () => ({ ok: true })) },
    getAppInfo: vi.fn(async () => ({ version: '0.9.5', platform: 'win32', logsDir: 'x', portable: false })),
  }
  window.bunker = bridge as unknown as DesktopBridge
})
afterEach(() => {
  cleanup()
  delete window.bunker
})

describe('FirewallPanel', () => {
  it('нет правила — кнопка «Разрешить»; после — «разрешены»', async () => {
    render(<FirewallPanel />)
    fireEvent.click(await screen.findByRole('button', { name: 'Разрешить подключения в брандмауэре' }))
    expect(await screen.findByText(/Подключения разрешены/)).toBeTruthy()
    expect(bridge.firewall.allow).toHaveBeenCalled()
  })
  it('отказ в правах — подсказка', async () => {
    bridge.firewall.allow.mockResolvedValue({ ok: false, reason: 'denied' })
    render(<FirewallPanel />)
    fireEvent.click(await screen.findByRole('button', { name: 'Разрешить подключения в брандмауэре' }))
    expect(await screen.findByText(/не дали прав администратора/)).toBeTruthy()
  })
})

describe('UpdatePanel', () => {
  it('установленная версия: есть новая — «Скачать и установить»', async () => {
    render(<UpdatePanel />)
    fireEvent.click(screen.getByRole('button', { name: 'Проверить обновления' }))
    expect(await screen.findByText('Доступна версия 1.0.0')).toBeTruthy()
    expect(screen.getByText('- Установщик')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Скачать и установить' }))
    await act(async () => {})
    expect(bridge.updates.install).toHaveBeenCalled()
  })
  it('портативная версия — ссылка на страницу релиза', async () => {
    bridge.getAppInfo.mockResolvedValue({ version: '0.9.5', platform: 'win32', logsDir: 'x', portable: true })
    render(<UpdatePanel />)
    await act(async () => {})
    fireEvent.click(screen.getByRole('button', { name: 'Проверить обновления' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Открыть страницу релиза' }))
    expect(bridge.updates.openRelease).toHaveBeenCalledWith(available.url)
    expect(screen.queryByRole('button', { name: 'Скачать и установить' })).toBeNull()
  })
  it('без интернета — спокойное сообщение; во время партии установка недоступна', async () => {
    bridge.updates.check.mockResolvedValueOnce({ status: 'failed', reason: 'offline' })
    render(<UpdatePanel />)
    fireEvent.click(screen.getByRole('button', { name: 'Проверить обновления' }))
    expect(await screen.findByText(/Не удалось проверить: нет связи с GitHub/)).toBeTruthy()
    bridge.updates.install.mockResolvedValue({ ok: false, reason: 'inGame' })
    fireEvent.click(screen.getByRole('button', { name: 'Проверить обновления' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Скачать и установить' }))
    expect(await screen.findByText(/Сейчас идёт партия/)).toBeTruthy()
  })
  it('галочка «проверять при запуске» запоминается', () => {
    render(<UpdatePanel />)
    fireEvent.click(screen.getByLabelText('Проверять обновления при запуске'))
    expect(localStorage.getItem('kb.checkUpdates')).toBe('false')
  })
})

describe('UpdateBanner', () => {
  it('при запуске один раз проверяет и показывает новую версию', async () => {
    const { unmount } = render(<UpdateBanner />)
    expect(await screen.findByText('Доступна версия 1.0.0')).toBeTruthy()
    unmount()
    render(<UpdateBanner />)
    await act(async () => {})
    expect(bridge.updates.check).toHaveBeenCalledTimes(1)
  })
  it('выключено в настройках — не проверяет', async () => {
    localStorage.setItem('kb.checkUpdates', 'false')
    render(<UpdateBanner />)
    await act(async () => {})
    expect(bridge.updates.check).not.toHaveBeenCalled()
  })
})
