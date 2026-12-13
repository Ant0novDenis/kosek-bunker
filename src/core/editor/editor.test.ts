import { describe, expect, it } from 'vitest'
import { clone, minimalPack } from '../pack/fixtures'
import { validatePack } from '../pack/validate'
import { applyEdit, commit, createHistory, HISTORY_LIMIT, newPack, redo, undo, uniqueId } from './editor'

describe('applyEdit', () => {
  it('не меняет исходный пак', () => {
    const p = minimalPack()
    const before = JSON.stringify(p)
    applyEdit(p, { type: 'addCategory' })
    expect(JSON.stringify(p)).toBe(before)
  })

  it('добавляет категорию с уникальным id и одной картой; удаляет и перемещает', () => {
    let p = applyEdit(minimalPack(), { type: 'addCategory' })
    expect(p.categories.map((c) => c.id)).toEqual(['biology', 'profession', 'category'])
    p = applyEdit(p, { type: 'addCategory' })
    expect(p.categories.at(-1)!.id).toBe('category-2')
    expect(p.categories.at(-1)!.cards).toHaveLength(1)
    p = applyEdit(p, { type: 'moveCategory', index: 3, to: 0 })
    expect(p.categories[0]!.id).toBe('category-2')
    p = applyEdit(p, { type: 'removeCategory', index: 0 })
    expect(p.categories.map((c) => c.id)).toEqual(['biology', 'profession', 'category'])
  })

  it('переименование категории и смена свойств', () => {
    let p = applyEdit(minimalPack(), { type: 'setText', target: { kind: 'categoryName', category: 0 }, lang: 'ru', value: 'Пол и возраст' })
    p = applyEdit(p, { type: 'updateCategory', index: 0, patch: { perPlayer: 2, firstRound: true } })
    expect(p.categories[0]).toMatchObject({ name: { ru: 'Пол и возраст', en: 'Biology' }, perPlayer: 2, firstRound: true })
  })

  it('карты: добавить, править текст и теги, переместить, удалить', () => {
    let p = applyEdit(minimalPack(), { type: 'addCard', category: 1 })
    const added = p.categories[1]!.cards.at(-1)!
    expect(added.id).toBe('card')
    expect(added.text).toEqual({ ru: '', en: '' })
    p = applyEdit(p, { type: 'setText', target: { kind: 'cardText', category: 1, index: 16 }, lang: 'ru', value: 'Пожарный' })
    p = applyEdit(p, { type: 'updateCard', category: 1, index: 16, patch: { tags: ['rescue'], weight: 2 } })
    expect(p.categories[1]!.cards[16]).toMatchObject({ text: { ru: 'Пожарный' }, tags: ['rescue'], weight: 2 })
    p = applyEdit(p, { type: 'moveCard', category: 1, index: 16, to: 0 })
    expect(p.categories[1]!.cards[0]!.id).toBe('card')
    p = applyEdit(p, { type: 'removeCard', category: 1, index: 0 })
    expect(p.categories[1]!.cards).toHaveLength(16)
  })

  it('пустой текст на языке удаляет перевод', () => {
    const p = applyEdit(minimalPack(), { type: 'setText', target: { kind: 'packName' }, lang: 'en', value: '' })
    expect(p.name).toEqual({ ru: 'Тест' })
  })

  it('описание пака создаётся и удаляется', () => {
    let p = applyEdit(minimalPack(), { type: 'setText', target: { kind: 'packDescription' }, lang: 'ru', value: 'Описание' })
    expect(p.description).toEqual({ ru: 'Описание' })
    p = applyEdit(p, { type: 'setText', target: { kind: 'packDescription' }, lang: 'ru', value: '' })
    expect(p.description).toBeUndefined()
  })

  it('неверные индексы — без изменений', () => {
    const p = minimalPack()
    expect(applyEdit(p, { type: 'removeCategory', index: 9 })).toEqual(p)
    expect(applyEdit(p, { type: 'updateCard', category: 0, index: 99, patch: { weight: 3 } })).toEqual(p)
    expect(applyEdit(p, { type: 'moveCard', category: 0, index: 0, to: 99 })).toEqual(p)
  })

  it('метаданные пака', () => {
    const p = applyEdit(minimalPack(), { type: 'setMeta', patch: { author: 'Kosek', version: '2.0', languages: ['ru'] } })
    expect(p).toMatchObject({ author: 'Kosek', version: '2.0', languages: ['ru'] })
  })
})

describe('uniqueId и newPack', () => {
  it('uniqueId', () => {
    expect(uniqueId('card', [])).toBe('card')
    expect(uniqueId('card', ['card', 'card-2'])).toBe('card-3')
  })
  it('новый пак проходит схему (предупреждения допустимы)', () => {
    const p = newPack('my-pack', ['ru', 'en'])
    const errors = validatePack(p).issues.filter((i) => i.severity === 'error')
    // у черновика пустые тексты — единственные ошибки, их и покажет панель проверки
    expect(new Set(errors.map((e) => e.code))).toEqual(new Set(['schema.empty']))
    expect(p.id).toBe('my-pack')
    expect(p.categories).toHaveLength(10)
  })
})

describe('история', () => {
  it('отмена и повтор', () => {
    let h = createHistory(minimalPack())
    h = commit(h, { type: 'addCategory' })
    h = commit(h, { type: 'addCategory' })
    expect(h.present.categories).toHaveLength(4)
    h = undo(h)
    expect(h.present.categories).toHaveLength(3)
    h = undo(h)
    h = undo(h) // за пределами — без изменений
    expect(h.present.categories).toHaveLength(2)
    h = redo(h)
    expect(h.present.categories).toHaveLength(3)
    h = commit(h, { type: 'removeCategory', index: 0 })
    expect(h.future).toEqual([]) // новое действие сбрасывает повтор
  })
  it('операция без изменений не попадает в историю', () => {
    const h = commit(createHistory(minimalPack()), { type: 'removeCategory', index: 42 })
    expect(h.past).toHaveLength(0)
  })
  it('история ограничена', () => {
    let h = createHistory(clone(minimalPack()))
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) h = commit(h, { type: 'setMeta', patch: { version: String(i) } })
    expect(h.past.length).toBe(HISTORY_LIMIT)
  })
})

describe('newPack со стандартными категориями', () => {
  it('новый пак сразу содержит десять стандартных категорий (по пустой карте в каждой)', () => {
    const p = newPack('my', ['ru', 'en'])
    expect(p.categories.map((c) => c.name.ru)).toEqual([
      'Пол', 'Телосложение', 'Человеческая черта', 'Профессия', 'Здоровье',
      'Хобби/Увлечение', 'Фобия/Страх', 'Крупный инвентарь', 'Рюкзак', 'Дополнительное сведение',
    ])
    expect(p.categories.find((c) => c.id === 'profession')!.firstRound).toBe(true)
    expect(p.categories.every((c) => c.cards.length === 1)).toBe(true)
    expect(p.categories[0]!.name.en).toBe('Sex & age')
  })
})
