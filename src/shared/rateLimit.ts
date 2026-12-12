export interface RateLimiter {
  /** true — действие разрешено (и учтено), false — лимит исчерпан. */
  tryTake(): boolean
}

/** Не больше `max` действий за скользящее окно `windowMs`. */
export function createRateLimiter(max: number, windowMs: number, now: () => number = Date.now): RateLimiter {
  const taken: number[] = []
  return {
    tryTake() {
      const t = now()
      while (taken.length > 0 && t - taken[0]! >= windowMs) taken.shift()
      if (taken.length >= max) return false
      taken.push(t)
      return true
    },
  }
}
