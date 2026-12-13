import { hasRanges, rollRanges } from '../pack/textTemplate'
import { evaluateCondition, type HeldCard } from '../pack/conditions'
import type { Card, Pack } from '../pack/types'
import { GameError } from './errors'
import { weightedIndex, type Rng } from './rng'
import type { DealtCard } from './types'

export interface DealResult {
  hands: Record<string, DealtCard[]>
  /** Случаи, когда условие ни одной оставшейся карты не выполнилось и карта выдана без учёта условий. */
  fallbacks: { player: string; category: string; card: string }[]
}

/** Проверка, хватит ли карт: бросает GameError('notEnoughCards'|'unknownCategory'). */
export function assertDealable(pack: Pack, categories: readonly string[], players: number): void {
  for (const id of categories) {
    const cat = pack.categories.find((c) => c.id === id)
    if (!cat) throw new GameError('unknownCategory', { category: id })
    const need = players * cat.perPlayer
    if (cat.cards.some((k) => hasRanges(k.text))) continue // карты-шаблоны выдаются многократно
    if (cat.cards.length < need) throw new GameError('notEnoughCards', { category: id, have: cat.cards.length, need })
  }
}

/**
 * Раздача: категории по порядку, в каждой — игрокам по очереди perPlayer карт, без повторов,
 * по весам, с учётом условий `requires` (по уже розданным картам игрока и числу игроков).
 */
export function dealHands(pack: Pack, categories: readonly string[], players: readonly string[], rng: Rng): DealResult {
  assertDealable(pack, categories, players.length)
  const hands: Record<string, DealtCard[]> = Object.fromEntries(players.map((p) => [p, []]))
  const fallbacks: DealResult['fallbacks'] = []
  const cardIndex = new Map<string, Card>()
  for (const c of pack.categories) for (const k of c.cards) cardIndex.set(`${c.id}/${k.id}`, k)
  const held = (p: string): HeldCard[] =>
    hands[p]!.map((d) => ({ category: d.category, id: d.card, tags: cardIndex.get(`${d.category}/${d.card}`)?.tags ?? [] }))

  for (const catId of categories) {
    const cat = pack.categories.find((c) => c.id === catId)!
    const remaining = [...cat.cards]
    for (let k = 0; k < cat.perPlayer; k++) {
      for (const p of players) {
        const ctx = { playerCards: held(p), playerCount: players.length, random: () => rng.next() }
        let eligible = remaining.filter((c) => !c.requires || evaluateCondition(c.requires, ctx))
        const fallback = eligible.length === 0
        if (fallback) eligible = remaining
        const chosen = eligible[weightedIndex(eligible.map((c) => c.weight), rng)]!
        // Карта-шаблон с диапазоном ({18-90}) остаётся в колоде: у каждого своё число.
        const rolls = rollRanges(chosen.text, rng)
        if (!rolls) remaining.splice(remaining.indexOf(chosen), 1)
        hands[p]!.push({ category: catId, card: chosen.id, revealed: false, ...(rolls ? { rolls } : {}) })
        if (fallback) fallbacks.push({ player: p, category: catId, card: chosen.id })
      }
    }
  }
  return { hands, fallbacks }
}
