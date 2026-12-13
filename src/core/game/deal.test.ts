import { describe, expect, it } from 'vitest'
import type { Pack } from '../pack/types'
import { assertDealable, dealHands } from './deal'
import { GameError } from './errors'
import { createRng, seedRng } from './rng'
import { gamePack } from './testkit'

const players = (n: number) => Array.from({ length: n }, (_, i) => `p${i + 1}`)
const cats = ['biology', 'profession', 'fact']

describe('dealHands', () => {
  it('каждому — по perPlayer карт каждой категории, в порядке категорий, все закрыты', () => {
    const { hands } = dealHands(gamePack(), cats, players(5), createRng(seedRng(1)))
    for (const h of Object.values(hands)) {
      expect(h.map((c) => c.category)).toEqual(['biology', 'profession', 'fact', 'fact'])
      expect(h.every((c) => !c.revealed)).toBe(true)
    }
  })

  it('карты не повторяются', () => {
    const { hands } = dealHands(gamePack(), cats, players(16), createRng(seedRng(2)))
    const all = Object.values(hands).flat().map((c) => `${c.category}/${c.card}`)
    expect(new Set(all).size).toBe(all.length)
  })

  it('детерминирована при одинаковом зерне', () => {
    const a = dealHands(gamePack(), cats, players(8), createRng(seedRng(9)))
    const b = dealHands(gamePack(), cats, players(8), createRng(seedRng(9)))
    expect(a).toEqual(b)
  })

  it('только участвующие категории', () => {
    const { hands } = dealHands(gamePack(), ['profession'], players(4), createRng(seedRng(1)))
    expect(hands['p1']!.map((c) => c.category)).toEqual(['profession'])
  })

  it('учитывает условия requires по уже розданным картам', () => {
    const pack: Pack = gamePack()
    // Профессии 1..10 только для female, 11..20 только для male.
    pack.categories[1]!.cards.forEach((c, i) => {
      c.requires = { type: 'hasTag', category: 'biology', tag: i < 10 ? 'female' : 'male' }
    })
    for (let seed = 1; seed <= 20; seed++) {
      const { hands, fallbacks } = dealHands(pack, cats, players(8), createRng(seedRng(seed)))
      expect(fallbacks).toEqual([])
      for (const h of Object.values(hands)) {
        const bio = pack.categories[0]!.cards.find((c) => c.id === h[0]!.card)!
        const profIdx = Number(h[1]!.card.slice(4))
        expect(bio.tags[0]).toBe(profIdx <= 10 ? 'female' : 'male')
      }
    }
  })

  it('учитывает веса', () => {
    const pack = gamePack()
    pack.categories = [pack.categories[1]!]
    pack.categories[0]!.cards[0]!.weight = 50
    let hits = 0
    for (let seed = 1; seed <= 200; seed++) {
      const { hands } = dealHands(pack, ['profession'], ['p1'], createRng(seedRng(seed)))
      if (hands['p1']![0]!.card === 'prof1') hits++
    }
    expect(hits).toBeGreaterThan(100) // 50/(50+19) ≈ 72%
  })

  it('если подходящих по условию карт не осталось — выдаёт любую и сообщает о fallback', () => {
    const pack = gamePack()
    pack.categories[1]!.cards.forEach((c) => (c.requires = { type: 'playerCount', min: 100 }))
    const r = dealHands(pack, cats, players(4), createRng(seedRng(1)))
    expect(r.fallbacks).toHaveLength(4)
    expect(r.fallbacks[0]).toMatchObject({ category: 'profession' })
  })
})

describe('assertDealable', () => {
  it('нехватка карт → GameError notEnoughCards', () => {
    const pack = gamePack()
    pack.categories[2]!.cards = pack.categories[2]!.cards.slice(0, 10)
    try {
      assertDealable(pack, cats, 6)
      expect.unreachable()
    } catch (e) {
      expect(e).toBeInstanceOf(GameError)
      expect((e as GameError).code).toBe('notEnoughCards')
      expect((e as GameError).params).toEqual({ category: 'fact', have: 10, need: 12 })
    }
  })
  it('неизвестная категория → unknownCategory', () => {
    expect(() => assertDealable(gamePack(), ['nope'], 4)).toThrow(/unknownCategory/)
  })
  it('достаточно карт — без ошибки', () => {
    expect(() => assertDealable(gamePack(), cats, 16)).not.toThrow()
  })
})

describe('карты-шаблоны с диапазоном', () => {
  it('выдаются многим игрокам, у каждого своё число в пределах; карт может быть меньше, чем игроков', () => {
    const p = gamePack()
    p.categories[0]!.cards = [
      { id: 'man', text: { ru: 'Мужчина, {18-90|год|года|лет}', en: 'Man, {18-90}' }, tags: ['male'], weight: 1 },
      { id: 'woman', text: { ru: 'Женщина, {18-90|год|года|лет}', en: 'Woman, {18-90}' }, tags: ['female'], weight: 1 },
    ]
    const ids = Array.from({ length: 8 }, (_, i) => `p${i}`)
    const { hands } = dealHands(p, [p.categories[0]!.id], ids, createRng(seedRng(7)))
    for (const id of ids) {
      const c = hands[id]![0]!
      expect(['man', 'woman']).toContain(c.card)
      expect(c.rolls).toHaveLength(1)
      expect(c.rolls![0]).toBeGreaterThanOrEqual(18)
      expect(c.rolls![0]).toBeLessThanOrEqual(90)
    }
    expect(new Set(ids.map((id) => hands[id]![0]!.rolls![0])).size).toBeGreaterThan(1)
  })
})
