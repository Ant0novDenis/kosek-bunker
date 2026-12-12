import { describe, expect, it } from 'vitest'
import { resumeGame } from './resume'
import { act, HOST, newGame, T0 } from './testkit'

describe('resumeGame', () => {
  it('сдвигает срок фазы на время простоя', () => {
    const s = act(newGame(4), HOST, { type: 'next' }, T0) // срок T0 + 60 000
    const savedAt = T0 + 20_000 // осталось 40 с
    const r = resumeGame(s, savedAt, T0 + 500_000)
    expect(r.deadline).toBe(T0 + 500_000 + 40_000)
    expect(s.deadline).toBe(T0 + 60_000) // исходное не меняется
  })
  it('если срок уже прошёл к моменту сохранения — даёт 5 секунд', () => {
    const s = act(newGame(4), HOST, { type: 'next' }, T0)
    expect(resumeGame(s, T0 + 90_000, T0 + 100_000).deadline).toBe(T0 + 105_000)
  })
  it('без таймера — без изменений', () => {
    const s = newGame(4)
    expect(resumeGame(s, T0, T0 + 1000)).toEqual(s)
  })
})
