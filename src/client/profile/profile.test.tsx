// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { initI18n } from '../i18n'
import { Avatar, avatarColor } from './Avatar'
import { Decor } from './Decor'
import { fitSize } from './image'
import { ProfileSection } from './ProfileSection'
import { SKINS, useProfile } from './profileStore'

vi.mock('./image', async (orig) => ({
  ...(await orig<typeof import('./image')>()),
  readAvatar: vi.fn(async () => 'data:image/jpeg;base64,AAAA'),
  readBackground: vi.fn(async () => 'data:image/jpeg;base64,BBBB'),
}))

beforeEach(async () => {
  await initI18n('ru')
  localStorage.clear()
  useProfile.getState().reset()
})
afterEach(cleanup)

describe('fitSize', () => {
  it('вписывает с сохранением пропорций и не увеличивает', () => {
    expect(fitSize(2000, 1000, 1280)).toEqual({ w: 1280, h: 640 })
    expect(fitSize(500, 1000, 1280)).toEqual({ w: 500, h: 1000 })
    expect(fitSize(1000, 3000, 1280)).toEqual({ w: 427, h: 1280 })
  })
})

describe('Avatar', () => {
  it('картинка, если есть; иначе первая буква на цветном круге (цвет стабилен)', () => {
    const { container, rerender } = render(<Avatar name="Аня" src="data:image/png;base64,AA" />)
    expect(container.querySelector('img')!.getAttribute('src')).toBe('data:image/png;base64,AA')
    rerender(<Avatar name="боря" />)
    expect(screen.getByText('Б')).toBeTruthy()
    expect(avatarColor('Боря')).toBe(avatarColor('Боря'))
  })
})

describe('профиль', () => {
  it('загрузка и удаление аватара и фона; выбор темы; всё сохраняется', async () => {
    render(<ProfileSection />)
    const file = new File(['x'], 'a.png', { type: 'image/png' })
    await act(async () => fireEvent.change(screen.getByLabelText('Загрузить аватар'), { target: { files: [file] } }))
    expect(useProfile.getState().avatar).toBe('data:image/jpeg;base64,AAAA')
    await act(async () => fireEvent.change(screen.getByLabelText('Загрузить фон'), { target: { files: [file] } }))
    expect(useProfile.getState().background).toBe('data:image/jpeg;base64,BBBB')
    fireEvent.click(screen.getByRole('radio', { name: /Дворфийская/ }))
    expect(useProfile.getState().skin).toBe('dwarf')
    expect(JSON.parse(localStorage.getItem('kb.profile')!)).toMatchObject({ avatar: 'data:image/jpeg;base64,AAAA', skin: 'dwarf' })
    fireEvent.click(screen.getByRole('button', { name: 'Убрать аватар' }))
    expect(useProfile.getState().avatar).toBe('')
  })

  it('все темы есть в списке', () => {
    render(<ProfileSection />)
    const names = screen.getAllByRole('radio').map((r) => r.getAttribute('aria-label'))
    expect(names).toEqual(['Без оформления', 'Дворфийская колонна', 'Сакура', 'Гермодверь', 'Хвойный лес'])
    expect(names).toHaveLength(SKINS.length)
  })

  it('оформление рисует фон и декор выбранной темы', () => {
    useProfile.getState().set({ background: 'data:image/jpeg;base64,BBBB', skin: 'sakura' })
    const { container } = render(<Decor />)
    expect((container.querySelector('.decor-bg') as HTMLElement).style.backgroundImage).toContain('BBBB')
    expect(container.querySelector('.skin-sakura')).toBeTruthy()
    act(() => useProfile.getState().set({ skin: 'none', background: '' }))
    expect(container.querySelector('.decor-bg')).toBeNull()
    expect(container.querySelector('[class*="skin-"]')).toBeNull()
  })
})
