// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { minimalPack } from '@core/pack/fixtures'
import { initI18n } from '../i18n'
import { ConditionEditor } from './ConditionEditor'
import { EffectsEditor } from './EffectsEditor'

beforeEach(async () => {
  await initI18n('ru')
})
afterEach(cleanup)
const pack = minimalPack()

describe('ConditionEditor', () => {
  it('без условия — можно добавить; выбор типа даёт условие с полями по умолчанию', () => {
    const onChange = vi.fn()
    render(<ConditionEditor pack={pack} value={undefined} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Тип условия'), { target: { value: 'hasTag' } })
    expect(onChange).toHaveBeenLastCalledWith({ type: 'hasTag', tag: '' })
  })

  it('«все условия»: можно добавить вложенное, и оно редактируется', () => {
    const onChange = vi.fn()
    const { rerender } = render(<ConditionEditor pack={pack} value={{ type: 'all', of: [] }} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Условие' }))
    expect(onChange).toHaveBeenLastCalledWith({ type: 'all', of: [{ type: 'hasTag', tag: '' }] })
    rerender(<ConditionEditor pack={pack} value={{ type: 'all', of: [{ type: 'hasTag', tag: '' }] }} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Тег'), { target: { value: 'female' } })
    expect(onChange).toHaveBeenLastCalledWith({ type: 'all', of: [{ type: 'hasTag', tag: 'female' }] })
  })

  it('«есть карта»: выбор категории и карты из пака', () => {
    const onChange = vi.fn()
    render(<ConditionEditor pack={pack} value={{ type: 'hasCard', category: 'biology', card: 'bio1' }} onChange={onChange} />)
    const card = screen.getByLabelText('Карта') as HTMLSelectElement
    expect(card.options.length).toBeGreaterThanOrEqual(16)
    fireEvent.change(card, { target: { value: 'bio2' } })
    expect(onChange).toHaveBeenLastCalledWith({ type: 'hasCard', category: 'biology', card: 'bio2' })
  })

  it('диапазон и шанс — числа; «убрать условие»', () => {
    const onChange = vi.fn()
    render(<ConditionEditor pack={pack} value={{ type: 'chance', p: 0.5 }} onChange={onChange} removable />)
    fireEvent.change(screen.getByLabelText('Вероятность'), { target: { value: '0.25' } })
    expect(onChange).toHaveBeenLastCalledWith({ type: 'chance', p: 0.25 })
    fireEvent.click(screen.getByRole('button', { name: 'Убрать условие' }))
    expect(onChange).toHaveBeenLastCalledWith(undefined)
  })
})

describe('EffectsEditor', () => {
  it('добавить эффект, сменить тип, задать категорию и число', () => {
    const onChange = vi.fn()
    const { rerender } = render(<EffectsEditor pack={pack} value={[]} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: '+ Эффект' }))
    expect(onChange).toHaveBeenLastCalledWith([{ type: 'immunity' }])
    rerender(<EffectsEditor pack={pack} value={[{ type: 'immunity' }]} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('Эффект'), { target: { value: 'swapCategory' } })
    expect(onChange).toHaveBeenLastCalledWith([{ type: 'swapCategory', category: 'biology' }])
    rerender(<EffectsEditor pack={pack} value={[{ type: 'changeSeats', delta: 1 }]} onChange={onChange} />)
    fireEvent.change(screen.getByLabelText('На сколько мест'), { target: { value: '-2' } })
    expect(onChange).toHaveBeenLastCalledWith([{ type: 'changeSeats', delta: -2 }])
    const row = document.querySelector('.effect-row') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'Убрать эффект' }))
    expect(onChange).toHaveBeenLastCalledWith([])
  })
})

describe('подсказка тегов', () => {
  it('поле «Тег» предлагает теги карт пака, а тег бункера — теги карт бункера', () => {
    const p = minimalPack()
    p.categories[0]!.cards[0]!.tags = ['медик', 'сильный']
    p.bunker = { area: { min: 1, max: 2 }, stay: { min: 1, max: 2 }, supplies: { min: 1, max: 2 }, cards: [{ id: 'b', text: { ru: 'Склад' }, tags: ['склад'], weight: 1 }] }
    const { rerender } = render(<ConditionEditor pack={p} value={{ type: 'hasTag', tag: '' }} onChange={vi.fn()} />)
    const input = screen.getByLabelText('Тег') as HTMLInputElement
    const options = [...document.getElementById(input.getAttribute('list')!)!.querySelectorAll('option')].map((o) => o.getAttribute('value'))
    expect(options).toEqual(expect.arrayContaining(['медик', 'сильный']))
    expect(options).not.toContain('склад')
    rerender(<ConditionEditor pack={p} value={{ type: 'bunkerHasTag', tag: '' }} onChange={vi.fn()} />)
    const b = screen.getByLabelText('Тег') as HTMLInputElement
    expect([...document.getElementById(b.getAttribute('list')!)!.querySelectorAll('option')].map((o) => o.getAttribute('value'))).toEqual(['склад'])
  })
})
