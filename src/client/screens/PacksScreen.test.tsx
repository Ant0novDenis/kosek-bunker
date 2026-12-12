// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { PackList, PackSummary } from '@shared/packs'
import type { DesktopBridge, PacksBridge } from '../bridge'
import { initI18n } from '../i18n'
import { PacksScreen } from './PacksScreen'

const standard: PackSummary = {
  id: 'standard', name: { ru: 'Стандартный', en: 'Standard' }, version: '1.0.0', author: 'Kosek',
  languages: ['ru', 'en'], builtIn: true, categoryCount: 9, cardCount: 319, warningCount: 0,
}
const mine: PackSummary = {
  ...standard, id: 'mine', name: { ru: 'Мой' }, languages: ['ru'], builtIn: false, author: undefined,
  categoryCount: 2, cardCount: 32, warningCount: 2,
}

let list: PackList
let packs: { [K in keyof PacksBridge]: ReturnType<typeof vi.fn> }

beforeEach(async () => {
  await initI18n('ru')
  list = { packs: [standard, mine], broken: [] }
  packs = {
    list: vi.fn(async () => list),
    importFile: vi.fn(),
    exportPack: vi.fn(),
    duplicate: vi.fn(),
    remove: vi.fn(async () => ({ ok: true })),
    removeBroken: vi.fn(async () => ({ ok: true })),
    get: vi.fn(),
    save: vi.fn(),
  }
  window.bunker = { packs } as unknown as DesktopBridge
})
afterEach(() => {
  cleanup()
  delete window.bunker
})

describe('PacksScreen', () => {
  it('показывает список паков: встроенный помечен, у него нет кнопки удаления', async () => {
    render(<PacksScreen />)
    expect(await screen.findByText('Стандартный')).toBeTruthy()
    expect(screen.getByText('встроенный')).toBeTruthy()
    expect(screen.getByText('Категорий: 9 · карт: 319')).toBeTruthy()
    expect(screen.getByText('Предупреждений: 2')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Удалить' })).toHaveLength(1)
  })

  it('импорт с ошибками показывает их со строкой и местом', async () => {
    packs.importFile.mockResolvedValue({
      ok: false, reason: 'invalid', fileName: 'bad.xml',
      issues: [
        { severity: 'error', code: 'xml.unknownElement', path: [], params: { name: 'cardd', parent: 'category' }, line: 12, column: 5 },
        { severity: 'warning', code: 'pack.missingTranslation', path: ['categories', 0, 'cards', 1, 'text'], params: { lang: 'en' }, where: { category: 'bio', card: 'x' } },
      ],
    })
    render(<PacksScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Импорт…' }))
    expect(await screen.findByText('Пак не импортирован: в файле есть ошибки.')).toBeTruthy()
    expect(screen.getByText('Неизвестный элемент <cardd> внутри <category>')).toBeTruthy()
    expect(screen.getByText('Строка 12, столбец 5')).toBeTruthy()
    expect(screen.getByText(/категория «bio», карта «x»/)).toBeTruthy()
  })

  it('пак уже есть → вопрос о замене → повтор с токеном и replace', async () => {
    packs.importFile
      .mockResolvedValueOnce({ ok: false, reason: 'exists', id: 'mine', issues: [], token: 't1', fileName: 'm.xml' })
      .mockResolvedValueOnce({ ok: true, replaced: true, issues: [], summary: mine, fileName: 'm.xml' })
    render(<PacksScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Импорт…' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Заменить' }))
    expect(await screen.findByText('Пак «Мой» заменён.')).toBeTruthy()
    expect(packs.importFile).toHaveBeenLastCalledWith({ token: 't1', replace: true })
    expect(packs.list).toHaveBeenCalledTimes(2) // список обновился
  })

  it('отмена выбора файла ничего не показывает', async () => {
    packs.importFile.mockResolvedValue({ ok: false, reason: 'cancelled' })
    render(<PacksScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Импорт…' }))
    await waitFor(() => expect(packs.importFile).toHaveBeenCalled())
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('удаление спрашивает подтверждение', async () => {
    render(<PacksScreen />)
    fireEvent.click(await screen.findByRole('button', { name: 'Удалить' }))
    expect(screen.getByText('Удалить пак «Мой»? Это нельзя отменить.')).toBeTruthy()
    expect(packs.remove).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Да, удалить' }))
    await waitFor(() => expect(packs.remove).toHaveBeenCalledWith('mine'))
    expect(await screen.findByText('Пак удалён.')).toBeTruthy()
  })

  it('экспорт сообщает путь; ошибка действия показывается текстом', async () => {
    packs.exportPack.mockResolvedValueOnce({ ok: true, path: 'C:/out/standard.xml' })
    packs.duplicate.mockResolvedValueOnce({ ok: false, reason: 'error', message: 'диск полон' })
    render(<PacksScreen />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Экспорт XML' }))[0]!)
    expect(await screen.findByText('Сохранено: C:/out/standard.xml')).toBeTruthy()
    fireEvent.click(screen.getAllByRole('button', { name: 'Сделать копию' })[0]!)
    expect(await screen.findByText('Не получилось: диск полон')).toBeTruthy()
  })

  it('после копии показывает название новой копии', async () => {
    packs.duplicate.mockResolvedValueOnce({ ok: true, id: 'standard-copy' })
    render(<PacksScreen />)
    await screen.findByText('Стандартный')
    list = { packs: [standard, { ...standard, id: 'standard-copy', name: { ru: 'Стандартный (копия)' }, builtIn: false }], broken: [] }
    fireEvent.click(screen.getAllByRole('button', { name: 'Сделать копию' })[0]!)
    expect(await screen.findByText('Создана копия «Стандартный (копия)».')).toBeTruthy()
  })

  it('нечитаемые файлы показываются с кнопкой удаления', async () => {
    list.broken = [{ file: 'old.bunkerpack', issues: [{ severity: 'error', code: 'archive.missingPackJson', path: [] }] }]
    render(<PacksScreen />)
    expect(await screen.findByText('old.bunkerpack')).toBeTruthy()
    expect(screen.getByText('В архиве нет файла pack.json')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Удалить файл' }))
    await waitFor(() => expect(packs.removeBroken).toHaveBeenCalledWith('old.bunkerpack'))
  })

  it('без десктоп-моста — пояснение', async () => {
    delete window.bunker
    render(<PacksScreen />)
    expect(screen.getByText('Паки хранятся и редактируются в десктоп-приложении хоста.')).toBeTruthy()
  })
})
