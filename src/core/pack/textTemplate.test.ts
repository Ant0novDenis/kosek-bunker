import { describe, expect, it } from 'vitest'
import { hasRanges, parseRanges, plural, renderLocalized, renderText, rollRanges } from './textTemplate'

describe('диапазоны в тексте карты', () => {
  it('разбор: {min-max} и формы слова', () => {
    expect(parseRanges('Мужчина, {60-120|год|года|лет}')).toEqual([{ min: 60, max: 120, forms: ['год', 'года', 'лет'] }])
    expect(parseRanges('Man, {18-90}')).toEqual([{ min: 18, max: 90 }])
    expect(parseRanges('Без чисел')).toEqual([])
    expect(hasRanges({ ru: 'a {1-2}', en: 'b' })).toBe(true)
  })

  it('склонение: русские три формы и английские две', () => {
    const ru = ['год', 'года', 'лет']
    expect([1, 2, 5, 11, 21, 22, 25, 101, 112].map((n) => `${n} ${plural(n, ru)}`)).toEqual([
      '1 год', '2 года', '5 лет', '11 лет', '21 год', '22 года', '25 лет', '101 год', '112 лет',
    ])
    expect(plural(1, ['year', 'years'])).toBe('year')
    expect(plural(7, ['year', 'years'])).toBe('years')
  })

  it('подстановка выпавших чисел; без чисел — диапазон', () => {
    expect(renderText('Мужчина, {60-120|год|года|лет}', [61])).toBe('Мужчина, 61 год')
    expect(renderText('Man, {60-120|year|years}', [61])).toBe('Man, 61 years')
    expect(renderText('Рост {150-200} см, вес {50-120} кг', [180, 75])).toBe('Рост 180 см, вес 75 кг')
    expect(renderText('Мужчина, {60-120|год|года|лет}')).toBe('Мужчина, 60–120 лет')
    expect(renderLocalized({ ru: 'Женщина, {18-29|год|года|лет}', en: 'Woman, {18-29}' }, [23])).toEqual({ ru: 'Женщина, 23 года', en: 'Woman, 23' })
  })

  it('бросок: числа в пределах; одинаковые для всех языков', () => {
    let i = 0
    const rng = { int: (n: number) => (i++ % 2 === 0 ? 0 : n - 1) }
    expect(rollRanges({ ru: '{60-120|год|года|лет} и {1-3}', en: '{60-120} and {1-3}' }, rng)).toEqual([60, 3])
    expect(rollRanges({ ru: 'без чисел' }, rng)).toBeUndefined()
  })
})
