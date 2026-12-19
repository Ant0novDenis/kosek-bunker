// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { initI18n } from '../i18n'
import { HomeScreenTip, platformOf } from './HomeScreenTip'

beforeEach(async () => {
  await initI18n('ru')
  localStorage.clear()
})
afterEach(cleanup)

describe('подсказка «добавить на экран „Домой“»', () => {
  it('определяет платформу по браузеру', () => {
    expect(platformOf('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari')).toBe('ios')
    expect(platformOf('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/120 Mobile')).toBe('android')
    expect(platformOf('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120')).toBe('desktop')
  })
  it('на iPhone — инструкция через «Поделиться»; скрыть — запоминается', () => {
    render(<HomeScreenTip userAgent="iPhone" standalone={false} />)
    fireEvent.click(screen.getByText('Добавить игру на экран «Домой»'))
    expect(screen.getByText(/«Поделиться»/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Больше не показывать' }))
    expect(screen.queryByText('Добавить игру на экран «Домой»')).toBeNull()
    expect(localStorage.getItem('kb.homeTipHidden')).toBe('true')
  })
  it('на Android — через меню браузера', () => {
    render(<HomeScreenTip userAgent="Android Chrome" standalone={false} />)
    fireEvent.click(screen.getByText('Добавить игру на экран «Домой»'))
    expect(screen.getByText(/⋮/)).toBeTruthy()
  })
  it('на компьютере или уже запущено с экрана «Домой» — не показывается', () => {
    const { container, rerender } = render(<HomeScreenTip userAgent="Windows NT" standalone={false} />)
    expect(container.textContent).toBe('')
    rerender(<HomeScreenTip userAgent="iPhone" standalone />)
    expect(container.textContent).toBe('')
  })
})
