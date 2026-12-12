import type { Condition } from './types'

/** Карта у игрока, достаточная для проверки условий. */
export interface HeldCard {
  category: string
  id: string
  tags: readonly string[]
}

/**
 * Что известно в момент проверки. Если нужных сведений нет (например, условие про бункер,
 * а бункера ещё нет), соответствующее условие ложно.
 */
export interface ConditionContext {
  /** Карты игрока, для которого проверяется условие (для раздачи — уже розданные). */
  playerCards?: readonly HeldCard[]
  /** Теги открытых карт бункера. */
  bunkerTags?: ReadonlySet<string>
  playerCount?: number
  aliveCount?: number
  /** Случайное число в [0, 1) — для `chance`. Передаётся с зерном, чтобы партии воспроизводились. */
  random?: () => number
}

export function evaluateCondition(c: Condition, ctx: ConditionContext): boolean {
  switch (c.type) {
    case 'all':
      return c.of.every((sub) => evaluateCondition(sub, ctx))
    case 'any':
      return c.of.some((sub) => evaluateCondition(sub, ctx))
    case 'not':
      return !evaluateCondition(c.of, ctx)
    case 'hasTag':
      return (ctx.playerCards ?? []).some(
        (k) => (c.category === undefined || k.category === c.category) && k.tags.includes(c.tag),
      )
    case 'hasCard':
      return (ctx.playerCards ?? []).some((k) => k.category === c.category && k.id === c.card)
    case 'bunkerHasTag':
      return ctx.bunkerTags?.has(c.tag) ?? false
    case 'playerCount':
      return inRange(ctx.playerCount, c.min, c.max)
    case 'aliveCount':
      return inRange(ctx.aliveCount, c.min, c.max)
    case 'chance':
      return ctx.random ? ctx.random() < c.p : false
  }
}

function inRange(value: number | undefined, min: number | undefined, max: number | undefined): boolean {
  if (value === undefined) return false
  return (min === undefined || value >= min) && (max === undefined || value <= max)
}
