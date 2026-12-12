import { describe, expect, it } from 'vitest'
import { nickSuggestion, normalizeNick } from './nick'

describe('normalizeNick', () => {
  it('обрезает и схлопывает пробелы', () => {
    expect(normalizeNick('  Kosek   Bunker ')).toEqual({ ok: true, nick: 'Kosek Bunker' })
  })
  it('пустой и слишком длинный', () => {
    expect(normalizeNick('   ')).toEqual({ ok: false, code: 'nick.empty' })
    expect(normalizeNick('я'.repeat(21))).toEqual({ ok: false, code: 'nick.tooLong' })
    expect(normalizeNick('я'.repeat(20))).toMatchObject({ ok: true })
  })
  it('убирает управляющие символы', () => {
    expect(normalizeNick('Ko\u0000sek\n')).toEqual({ ok: true, nick: 'Kosek' })
  })
  it('эмодзи считаются как один символ', () => {
    expect(normalizeNick('😀'.repeat(20))).toMatchObject({ ok: true })
  })
})

describe('nickSuggestion', () => {
  it('свободный ник — без предложения', () => {
    expect(nickSuggestion('Kosek', ['Аня', 'Боря'])).toBeUndefined()
  })
  it('занятый (без учёта регистра) — номер', () => {
    expect(nickSuggestion('kosek', ['Kosek'])).toBe('kosek 2')
    expect(nickSuggestion('Kosek', ['Kosek', 'Kosek 2', 'KOSEK 3'])).toBe('Kosek 4')
  })
  it('предложение не длиннее 20 символов', () => {
    const long = 'Я'.repeat(20)
    const s = nickSuggestion(long, [long])!
    expect([...s].length).toBeLessThanOrEqual(20)
    expect(s.endsWith(' 2')).toBe(true)
  })
})
