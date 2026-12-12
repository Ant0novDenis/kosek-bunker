// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { DesktopBridge } from '../bridge'
import { initI18n } from '../i18n'
import { createSessionStore } from '../net/session'
import { setSessionStore } from '../net/sessionStore'
import { useNav } from '../state/nav'
import { CreateLobbyScreen } from './CreateLobbyScreen'

let saves: { [K in keyof DesktopBridge['saves']]: ReturnType<typeof vi.fn> }
const okStart = { ok: true, info: { port: 47800, hostKey: 'K' } }

beforeEach(async () => {
  await initI18n('ru')
  setSessionStore(createSessionStore({ storage: localStorage, createSocket: () => ({ readyState: 0, send() {}, close() {}, onopen: null, onclose: null, onmessage: null, onerror: null }) }))
  saves = {
    info: vi.fn(async () => ({ name: 'Вчерашняя', savedAt: Date.UTC(2026, 11, 12, 21, 30), round: 3, phase: 'voting', players: 8 })),
    resume: vi.fn(async () => okStart),
    discard: vi.fn(async () => {}),
    exportFile: vi.fn(),
    importFile: vi.fn(async () => okStart),
  }
  window.bunker = { saves, host: { start: vi.fn(), info: vi.fn() } } as unknown as DesktopBridge
})
afterEach(() => {
  cleanup()
  delete window.bunker
})

describe('CreateLobbyScreen: сохранённая партия', () => {
  it('предлагает продолжить незавершённую партию и запускает её на выбранном порту', async () => {
    render(<CreateLobbyScreen />)
    expect(await screen.findByText(/Незавершённая партия «Вчерашняя»/)).toBeTruthy()
    expect(screen.getByText(/раунд 3, игроков 8/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Порт'), { target: { value: '47900' } })
    fireEvent.click(screen.getByRole('button', { name: 'Продолжить партию' }))
    await waitFor(() => expect(saves.resume).toHaveBeenCalledWith(47900))
    await waitFor(() => expect(useNav.getState().screen.name).toBe('lobby'))
  })

  it('удаление сохранения спрашивает подтверждение', async () => {
    render(<CreateLobbyScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить сохранение' }))
    expect(saves.discard).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Да, удалить' }))
    await waitFor(() => expect(saves.discard).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByText(/Незавершённая партия/)).toBeNull())
  })

  it('загрузка сохранения из файла; ошибка файла показывается', async () => {
    saves.info.mockResolvedValue(undefined)
    saves.importFile.mockResolvedValueOnce({ ok: false, code: 'error', message: 'invalid save' })
    render(<CreateLobbyScreen />)
    fireEvent.click(screen.getByRole('button', { name: 'Загрузить сохранение из файла…' }))
    expect(await screen.findByText(/Не удалось загрузить сохранение: invalid save/)).toBeTruthy()
  })
})
