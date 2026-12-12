// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { initI18n } from '../i18n'
import { ThemeSection } from './ThemeSection'
import { useTheme } from './themeStore'
import { DEFAULT_THEME } from './themeSettings'

beforeEach(async () => {
  await initI18n('ru')
  localStorage.clear()
  useTheme.setState({ ...DEFAULT_THEME })
})
afterEach(cleanup)

describe('ThemeSection', () => {
  it('выбор тёмной темы применяет цвета к документу и запоминается', () => {
    render(<ThemeSection />)
    fireEvent.click(screen.getByLabelText('Тёмная'))
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe('#17181a')
    expect(JSON.parse(localStorage.getItem('kb.theme')!).mode).toBe('dark')
  })

  it('своя тема: цвета из палитры, предупреждение о плохом контрасте, сохранение', () => {
    render(<ThemeSection />)
    fireEvent.click(screen.getByLabelText('Своя'))
    const [bg] = document.querySelectorAll('input[type="color"]') as NodeListOf<HTMLInputElement>
    fireEvent.change(bg!, { target: { value: '#123456' } })
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe('#123456')
    fireEvent.click(screen.getByLabelText('Текст'))
    const text = document.querySelectorAll('input[type="color"]')[3] as HTMLInputElement
    fireEvent.change(text, { target: { value: '#1a3a5a' } })
    expect(screen.getByRole('status').textContent).toMatch(/Плохо читается/)
    fireEvent.change(screen.getByPlaceholderText('Название темы'), { target: { value: 'Море' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    expect(useTheme.getState().saved.map((s) => s.name)).toEqual(['Море'])
  })
})
