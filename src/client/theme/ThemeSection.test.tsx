// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { initI18n } from '../i18n'
import { ThemeSection } from './ThemeSection'
import { useTheme } from './themeStore'
import { DEFAULT_THEME } from './themeSettings'
import { GALLERY } from './gallery'
import { useLook } from './lookStore'
import { contrastWarnings, derivePalette } from '@shared/theme/palette'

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

describe('галерея палитр', () => {
  it('10+ палитр, у всех хороший контраст и названия на обоих языках', async () => {
    expect(GALLERY.length).toBeGreaterThanOrEqual(10)
    expect(new Set(GALLERY.map((g) => g.id)).size).toBe(GALLERY.length)
    for (const g of GALLERY) expect([g.id, contrastWarnings(derivePalette(g.input))]).toEqual([g.id, []])
    const { default: i18n } = await import('i18next')
    for (const lang of ['ru', 'en']) for (const g of GALLERY) expect(i18n.getFixedT(lang)(`theme.gallery.${g.id}`)).not.toMatch(/^theme\./)
  })

  it('клик по палитре применяет её как свою тему', () => {
    render(<ThemeSection />)
    const g = GALLERY[0]!
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${i18nName(g.id)}`) }))
    expect(useTheme.getState().mode).toBe('custom')
    expect(useTheme.getState().custom).toEqual(g.input)
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe(g.input.bg)
  })
})

function i18nName(id: string) {
  return screen.getByText((_, el) => el?.getAttribute('data-palette') === id).textContent!
}

describe('вид интерфейса', () => {
  it('«Классика» включает оранжево-тёмную палитру и запоминается; «Убежище» возвращает', () => {
    useLook.getState().setLook('shelter')
    render(<ThemeSection />)
    fireEvent.click(screen.getByLabelText('Классика'))
    expect(useLook.getState().look).toBe('classic')
    expect(localStorage.getItem('kb.look')).toBe('"classic"')
    expect(useTheme.getState().custom).toEqual(GALLERY.find((g) => g.id === 'orange')!.input)
    fireEvent.click(screen.getByLabelText('Убежище'))
    expect(document.documentElement.dataset['look']).toBe('shelter')
  })
})

describe('вид по умолчанию', () => {
  it('на новом устройстве — «Классика» с оранжевой палитрой; если тема уже выбрана — палитру не трогаем', async () => {
    localStorage.clear()
    vi.resetModules()
    const fresh = await import('./lookStore')
    expect(fresh.useLook.getState().look).toBe('classic')
    const applyPalette = vi.fn()
    fresh.initLook(applyPalette)
    expect(applyPalette).toHaveBeenCalledOnce()
    expect(document.documentElement.dataset['look']).toBe('classic')
    localStorage.setItem('kb.theme', '{}')
    const again = vi.fn()
    fresh.initLook(again)
    expect(again).not.toHaveBeenCalled()
  })
})
