// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { initI18n } from '../i18n'
import { FullscreenButton, installFullscreenHotkey, toggleFullscreen } from './fullscreen'

let current: Element | null = null
beforeEach(async () => {
  await initI18n('ru')
  current = null
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => current })
  document.documentElement.requestFullscreen = vi.fn(async () => {
    current = document.documentElement
    document.dispatchEvent(new Event('fullscreenchange'))
  })
  document.exitFullscreen = vi.fn(async () => {
    current = null
    document.dispatchEvent(new Event('fullscreenchange'))
  })
})
afterEach(cleanup)

describe('полноэкранный режим', () => {
  it('переключение: вход и выход', async () => {
    await toggleFullscreen()
    expect(document.documentElement.requestFullscreen).toHaveBeenCalled()
    await toggleFullscreen()
    expect(document.exitFullscreen).toHaveBeenCalled()
  })

  it('кнопка меняет подпись по состоянию', async () => {
    render(<FullscreenButton />)
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'На весь экран' })))
    expect(screen.getByRole('button', { name: 'Выйти из полноэкранного режима' })).toBeTruthy()
  })

  it('F11 переключает режим', async () => {
    const off = installFullscreenHotkey()
    const ev = new KeyboardEvent('keydown', { key: 'F11', cancelable: true })
    await act(async () => void window.dispatchEvent(ev))
    expect(ev.defaultPrevented).toBe(true)
    expect(document.documentElement.requestFullscreen).toHaveBeenCalled()
    off()
  })
})
