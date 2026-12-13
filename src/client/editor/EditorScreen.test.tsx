// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { minimalPack } from '@core/pack/fixtures'
import type { DesktopBridge } from '../bridge'
import { initI18n } from '../i18n'
import { EditorScreen } from './EditorScreen'

let packs: { get: ReturnType<typeof vi.fn>; save: ReturnType<typeof vi.fn>; list: ReturnType<typeof vi.fn>; duplicate: ReturnType<typeof vi.fn> }

beforeEach(async () => {
  await initI18n('ru')
  localStorage.clear()
  packs = {
    list: vi.fn(async () => ({ packs: [], broken: [] })),
    get: vi.fn(async () => minimalPack()),
    save: vi.fn(async () => ({ ok: true, issues: [] })),
    duplicate: vi.fn(async () => ({ ok: true, id: 'test-copy' })),
  }
  window.bunker = { packs } as unknown as DesktopBridge
})
afterEach(() => {
  cleanup()
  delete window.bunker
})

const field = (scope: HTMLElement, label: RegExp) => within(scope).getAllByLabelText(label)[0] as HTMLInputElement

describe('EditorScreen', () => {
  it('загружает пак, переименовывает категорию, добавляет карту, отменяет и сохраняет', async () => {
    render(<EditorScreen packId="test" />)
    fireEvent.click(await screen.findByRole('button', { name: /Биология/ }))
    const main = document.querySelector('.editor-main') as HTMLElement
    fireEvent.change(field(main, /Название категории/), { target: { value: 'Пол и возраст' } })
    expect(screen.getByRole('button', { name: /Пол и возраст/ })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '+ Карта' }))
    expect(screen.getByText('Карты (17)')).toBeTruthy()
    // новая карта пустая → ошибки проверки, сохранить нельзя
    expect(screen.getByText(/Ошибок: \d+ — сохранить нельзя/)).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Сохранить' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }))
    expect(screen.getByText('Карты (16)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(packs.save).toHaveBeenCalled())
    const [saved, previousId] = packs.save.mock.calls[0]!
    expect(saved.categories[0].name.ru).toBe('Пол и возраст')
    expect(previousId).toBe('test')
    expect(await screen.findByText('Пак сохранён.')).toBeTruthy()
  })

  it('«Перейти» у ошибки выбирает нужную категорию и карту', async () => {
    const bad = minimalPack()
    bad.categories[1]!.cards[3]!.text.ru = ''
    packs.get.mockResolvedValueOnce(bad)
    render(<EditorScreen packId="test" />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Перейти' }))[0]!)
    expect(document.querySelector('.editor-card.focus')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Профессия' })).toBeTruthy()
  })

  it('черновик сохраняется и предлагается при следующем открытии', async () => {
    const { unmount } = render(<EditorScreen packId="test" />)
    fireEvent.click(await screen.findByRole('button', { name: '+ Категория' }))
    unmount()
    render(<EditorScreen packId="test" />)
    expect(await screen.findByText('Есть несохранённый черновик этого пака. Восстановить?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Восстановить' }))
    expect(within(document.querySelector('.editor-tree') as HTMLElement).getAllByRole('listitem')).toHaveLength(3)
  })

  it('тестовый персонаж — по карте из каждой категории', async () => {
    render(<EditorScreen packId="test" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Тестовый персонаж' }))
    const rows = document.querySelectorAll('.preview .card-row')
    expect(rows).toHaveLength(2)
    expect(rows[0]!.textContent).toMatch(/Биология/)
  })
})

describe('EditorScreen: просмотр встроенного пака', () => {
  it('встроенный пак правится на месте: id менять нельзя, сохраняется под своим id; копию сделать тоже можно', async () => {
    packs.list.mockResolvedValue({ packs: [{ id: 'test', builtIn: true }], broken: [] })
    render(<EditorScreen packId="test" />)
    expect(await screen.findByText(/Это встроенный пак/)).toBeTruthy()
    expect((screen.getByLabelText('id') as HTMLInputElement).matches(':disabled')).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: /Биология/ }))
    fireEvent.click(screen.getByRole('button', { name: '+ Карта' }))
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }))
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(packs.save).toHaveBeenCalled())
    expect(packs.save.mock.calls[0]![1]).toBe('test')
    fireEvent.click(screen.getByRole('button', { name: 'Сделать копию' }))
    await waitFor(() => expect(packs.duplicate).toHaveBeenCalledWith('test'))
  })
})

describe('EditorScreen: механики', () => {
  const fillAll = (root: HTMLElement, value: string) => {
    for (const el of root.querySelectorAll('.lang-inputs input, .lang-inputs textarea')) fireEvent.change(el, { target: { value } })
  }
  it('катастрофа, карта действия и угроза добавляются, заполняются и сохраняются', async () => {
    render(<EditorScreen packId="test" />)
    fireEvent.click(await screen.findByRole('button', { name: /^Катастрофы/ }))
    fireEvent.click(screen.getByRole('button', { name: '+ Катастрофа' }))
    fillAll(document.querySelector('.editor-main') as HTMLElement, 'Потоп')

    fireEvent.click(screen.getByRole('button', { name: /^Карты действий/ }))
    fireEvent.click(screen.getByRole('button', { name: '+ Карта действия' }))
    fillAll(document.querySelector('.editor-main') as HTMLElement, 'Разведка')

    fireEvent.click(screen.getByRole('button', { name: /^Угрозы/ }))
    fireEvent.click(screen.getByRole('button', { name: '+ Угроза' }))
    fillAll(document.querySelector('.editor-main') as HTMLElement, 'Холод')
    fireEvent.change(screen.getByLabelText('Тег'), { target: { value: 'warm' } })

    expect(screen.getByText('Ошибок нет')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(packs.save).toHaveBeenCalled())
    const saved = packs.save.mock.calls[0]![0]
    expect(saved.catastrophes[0]).toMatchObject({ id: 'catastrophe', title: { ru: 'Потоп' } })
    expect(saved.actionCards[0]).toMatchObject({ id: 'action', effects: [{ type: 'revealBunkerCard' }] })
    expect(saved.threats[0]).toMatchObject({ counter: { type: 'hasTag', tag: 'warm' } })
  })

  it('условие раздачи у карты задаётся конструктором', async () => {
    render(<EditorScreen packId="test" />)
    fireEvent.click(await screen.findByRole('button', { name: /Профессия/ }))
    const firstCard = document.querySelector('.editor-card') as HTMLElement
    fireEvent.change(within(firstCard).getByLabelText('Тип условия'), { target: { value: 'chance' } })
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(packs.save).toHaveBeenCalled())
    expect(packs.save.mock.calls[0]![0].categories[1].cards[0].requires).toEqual({ type: 'chance', p: 0.5 })
  })
})

describe('EditorScreen: один язык на экране', () => {
  it('у карты одно поле текста — на языке редактирования; язык можно сменить', async () => {
    render(<EditorScreen packId="test" />)
    fireEvent.click(await screen.findByRole('button', { name: /Профессия/ }))
    const card = document.querySelector('.editor-card') as HTMLElement
    expect(within(card).getAllByLabelText(/Текст/)).toHaveLength(1)
    expect(within(card).queryByText('en')).toBeNull()
    fireEvent.change(screen.getByLabelText('Язык текста'), { target: { value: 'en' } })
    const en = within(document.querySelector('.editor-card') as HTMLElement).getByLabelText(/Текст/) as HTMLInputElement
    expect(en.value).toBe(minimalPack().categories[1]!.cards[0]!.text.en)
  })

  it('механики разделы видны сразу под свойствами пака, до категорий', async () => {
    render(<EditorScreen packId="test" />)
    const nav = await screen.findByRole('navigation')
    const items = within(nav).getAllByRole('button').map((b) => b.textContent!.replace(/\d+$/, '').trim())
    expect(items.indexOf('Бункер')).toBeLessThan(items.findIndex((x) => x.startsWith('Биология')))
  })

  it('подсказка, что такое вес', async () => {
    render(<EditorScreen packId="test" />)
    fireEvent.click(await screen.findByRole('button', { name: /Профессия/ }))
    expect(screen.getByText(/Вес — как часто карта выпадает/)).toBeTruthy()
  })
})

describe('EditorScreen: копия встроенного пака', () => {
  it('после «Сделать копию» сохраняется именно копия (а не «такой id уже есть»)', async () => {
    packs.list.mockResolvedValue({ packs: [{ id: 'test', builtIn: true }], broken: [] })
    const { rerender } = render(<EditorScreen packId="test" />)
    await screen.findByRole('button', { name: 'Сделать копию' })
    packs.list.mockResolvedValue({ packs: [{ id: 'test', builtIn: true }, { id: 'test-copy', builtIn: false }], broken: [] })
    packs.get.mockResolvedValue({ ...minimalPack(), id: 'test-copy' })
    rerender(<EditorScreen packId="test-copy" />)
    fireEvent.click(await screen.findByRole('button', { name: 'Сохранить' }))
    await waitFor(() => expect(packs.save).toHaveBeenCalled())
    expect(packs.save.mock.calls[0]![1]).toBe('test-copy')
  })
})
