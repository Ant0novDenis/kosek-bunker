import { describe, expect, it, vi } from 'vitest'
import { evaluateCondition, type ConditionContext, type HeldCard } from './conditions'
import type { Condition } from './types'

const female: HeldCard = { category: 'biology', id: 'f30', tags: ['female', 'adult'] }
const doctor: HeldCard = { category: 'profession', id: 'doctor', tags: ['medic'] }
const ctx: ConditionContext = { playerCards: [female, doctor], playerCount: 8, aliveCount: 5, bunkerTags: new Set(['garden']) }
const ev = (c: Condition, x: ConditionContext = ctx) => evaluateCondition(c, x)

describe('evaluateCondition', () => {
  it('hasTag: в любой категории или в указанной', () => {
    expect(ev({ type: 'hasTag', tag: 'medic' })).toBe(true)
    expect(ev({ type: 'hasTag', tag: 'medic', category: 'profession' })).toBe(true)
    expect(ev({ type: 'hasTag', tag: 'medic', category: 'biology' })).toBe(false)
    expect(ev({ type: 'hasTag', tag: 'male' })).toBe(false)
  })

  it('hasCard', () => {
    expect(ev({ type: 'hasCard', category: 'profession', card: 'doctor' })).toBe(true)
    expect(ev({ type: 'hasCard', category: 'biology', card: 'doctor' })).toBe(false)
  })

  it('bunkerHasTag', () => {
    expect(ev({ type: 'bunkerHasTag', tag: 'garden' })).toBe(true)
    expect(ev({ type: 'bunkerHasTag', tag: 'armory' })).toBe(false)
  })

  it('playerCount / aliveCount: границы включительно, без границы — не ограничено', () => {
    expect(ev({ type: 'playerCount', min: 8 })).toBe(true)
    expect(ev({ type: 'playerCount', min: 9 })).toBe(false)
    expect(ev({ type: 'playerCount', max: 8 })).toBe(true)
    expect(ev({ type: 'playerCount', min: 4, max: 7 })).toBe(false)
    expect(ev({ type: 'aliveCount', max: 5 })).toBe(true)
    expect(ev({ type: 'aliveCount', min: 6 })).toBe(false)
    expect(ev({ type: 'playerCount' })).toBe(true)
  })

  it('chance использует переданный ГСЧ', () => {
    const random = vi.fn().mockReturnValueOnce(0.2).mockReturnValueOnce(0.8)
    expect(ev({ type: 'chance', p: 0.5 }, { random })).toBe(true)
    expect(ev({ type: 'chance', p: 0.5 }, { random })).toBe(false)
    expect(ev({ type: 'chance', p: 1 }, { random: () => 0.999 })).toBe(true)
    expect(ev({ type: 'chance', p: 0 }, { random: () => 0 })).toBe(false)
  })

  it('all / any / not', () => {
    const t: Condition = { type: 'hasTag', tag: 'female' }
    const f: Condition = { type: 'hasTag', tag: 'male' }
    expect(ev({ type: 'all', of: [t, t] })).toBe(true)
    expect(ev({ type: 'all', of: [t, f] })).toBe(false)
    expect(ev({ type: 'any', of: [f, t] })).toBe(true)
    expect(ev({ type: 'any', of: [f, f] })).toBe(false)
    expect(ev({ type: 'not', of: f })).toBe(true)
  })

  it('any/all вычисляются лениво (chance не тратит ГСЧ без нужды)', () => {
    const random = vi.fn(() => 0)
    ev({ type: 'any', of: [{ type: 'hasTag', tag: 'female' }, { type: 'chance', p: 0.5 }] }, { ...ctx, random })
    expect(random).not.toHaveBeenCalled()
  })

  it('нет нужных сведений → условие ложно', () => {
    expect(ev({ type: 'hasTag', tag: 'female' }, {})).toBe(false)
    expect(ev({ type: 'bunkerHasTag', tag: 'garden' }, {})).toBe(false)
    expect(ev({ type: 'playerCount', min: 1 }, {})).toBe(false)
    expect(ev({ type: 'chance', p: 0.9 }, {})).toBe(false)
    // но not от неизвестного — истинно, это ожидаемая логика
    expect(ev({ type: 'not', of: { type: 'hasTag', tag: 'female' } }, {})).toBe(true)
  })
})
