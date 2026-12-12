// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { App } from './App'
import { initI18n } from './i18n'
import { useNav } from './state/nav'

beforeEach(async () => {
  localStorage.clear()
  delete window.bunker
  useNav.setState({ screen: { name: 'home' } })
  await initI18n('ru')
})
afterEach(cleanup)

describe('App', () => {
  it('показывает главное меню', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'Kosek Бункер' })).toBeTruthy()
    for (const name of ['Создать лобби', 'Подключиться', 'Паки', 'Настройки']) {
      expect(screen.getByRole('button', { name })).toBeTruthy()
    }
  })

  it('переключает язык в настройках и запоминает выбор', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Настройки' }))
    fireEvent.change(screen.getByLabelText('Язык'), { target: { value: 'en' } })
    expect(screen.getByRole('heading', { name: 'Settings' })).toBeTruthy()
    expect(localStorage.getItem('kb.language')).toBe('"en"')
  })

  it('«Подключиться» открывает экран подключения с вводом адреса, «Назад» возвращает в меню', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Подключиться' }))
    expect(screen.getByText('Адрес вручную')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }))
    expect(screen.getByRole('button', { name: 'Создать лобби' })).toBeTruthy()
  })

  it('«Создать лобби» в браузере объясняет, что это только в приложении', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Создать лобби' }))
    expect(screen.getByText('Создать лобби можно только в приложении на компьютере.')).toBeTruthy()
  })

  it('«Паки» открывают экран паков', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Паки' }))
    expect(screen.getByRole('heading', { name: 'Паки' })).toBeTruthy()
  })

  it('в браузере (без десктоп-моста) вместо кнопки логов — пояснение', () => {
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Настройки' }))
    expect(screen.queryByRole('button', { name: 'Открыть папку логов' })).toBeNull()
    expect(screen.getByText('Логи хранятся на компьютере хоста.')).toBeTruthy()
  })

  it('в десктоп-приложении кнопка открывает папку логов через мост', async () => {
    let opened = 0
    window.bunker = {
      reportError: () => {},
      openLogsFolder: async () => {
        opened++
        return { ok: true }
      },
      getAppInfo: async () => ({ version: '0.1.0', platform: 'win32', logsDir: 'C:/logs' }),
      packs: {} as NonNullable<typeof window.bunker>['packs'],
    } as unknown as NonNullable<typeof window.bunker>
    render(<App />)
    fireEvent.click(screen.getByRole('button', { name: 'Настройки' }))
    fireEvent.click(screen.getByRole('button', { name: 'Открыть папку логов' }))
    await Promise.resolve()
    expect(opened).toBe(1)
  })
})
