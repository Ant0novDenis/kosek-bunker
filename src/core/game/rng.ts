/**
 * Детерминированный ГСЧ (sfc32). Состояние — четыре uint32, сериализуется в JSON вместе
 * с партией, поэтому после восстановления партия продолжает ту же последовательность.
 */
export type RngState = [number, number, number, number]

export interface Rng {
  /** Число в [0, 1). */
  next(): number
  /** Целое в [0, n). */
  int(n: number): number
  state(): RngState
}

/** Начальное состояние из числа (splitmix32), с прогревом. */
export function seedRng(seed: number): RngState {
  let s = seed >>> 0
  const split = () => {
    s = (s + 0x9e3779b9) >>> 0
    let z = s
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0
    return (z ^ (z >>> 16)) >>> 0
  }
  const state: RngState = [split(), split(), split(), split()]
  const rng = createRng(state)
  for (let i = 0; i < 12; i++) rng.next()
  return rng.state()
}

export function createRng(initial: RngState): Rng {
  let [a, b, c, d] = initial.map((v) => v >>> 0) as RngState
  const nextU32 = () => {
    const t = (((a + b) >>> 0) + d) >>> 0
    d = (d + 1) >>> 0
    a = b ^ (b >>> 9)
    b = (c + (c << 3)) >>> 0
    c = ((c << 21) | (c >>> 11)) >>> 0
    c = (c + t) >>> 0
    return t
  }
  const next = () => nextU32() / 4294967296
  return {
    next,
    int: (n) => Math.floor(next() * n),
    state: () => [a, b, c, d],
  }
}

/** Перемешивание Фишера — Йетса, возвращает новый массив. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1)
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** Выбор индекса по весам (веса > 0). */
export function weightedIndex(weights: readonly number[], rng: Rng): number {
  const total = weights.reduce((s, w) => s + w, 0)
  let r = rng.next() * total
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i]!
    if (r < 0) return i
  }
  return weights.length - 1
}
