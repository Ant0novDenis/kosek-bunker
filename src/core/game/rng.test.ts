import { describe, expect, it } from 'vitest'
import { createRng, seedRng, shuffle, weightedIndex } from './rng'

describe('rng', () => {
  it('одинаковое зерно → одинаковая последовательность; разное — разная', () => {
    const a = createRng(seedRng(42))
    const b = createRng(seedRng(42))
    const c = createRng(seedRng(43))
    const sa = Array.from({ length: 10 }, () => a.next())
    expect(Array.from({ length: 10 }, () => b.next())).toEqual(sa)
    expect(Array.from({ length: 10 }, () => c.next())).not.toEqual(sa)
  })

  it('значения в [0, 1), int в [0, n)', () => {
    const r = createRng(seedRng(1))
    for (let i = 0; i < 10_000; i++) {
      const v = r.next()
      expect(v >= 0 && v < 1).toBe(true)
      const k = r.int(7)
      expect(Number.isInteger(k) && k >= 0 && k < 7).toBe(true)
    }
  })

  it('состояние сохраняется в JSON и продолжает ту же последовательность', () => {
    const r = createRng(seedRng(7))
    r.next()
    r.next()
    const saved = JSON.parse(JSON.stringify(r.state()))
    const expected = [r.next(), r.next(), r.next()]
    const restored = createRng(saved)
    expect([restored.next(), restored.next(), restored.next()]).toEqual(expected)
  })

  it('распределение примерно равномерное', () => {
    const r = createRng(seedRng(99))
    const counts = [0, 0, 0, 0]
    for (let i = 0; i < 40_000; i++) counts[r.int(4)]!++
    for (const c of counts) expect(Math.abs(c - 10_000)).toBeLessThan(500)
  })

  it('shuffle — перестановка без потерь, исходный массив не меняется', () => {
    const src = [1, 2, 3, 4, 5, 6, 7, 8]
    const out = shuffle(src, createRng(seedRng(3)))
    expect([...out].sort()).toEqual(src)
    expect(src).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(out).not.toEqual(src)
  })

  it('weightedIndex учитывает веса', () => {
    const r = createRng(seedRng(5))
    const counts = [0, 0, 0]
    for (let i = 0; i < 30_000; i++) counts[weightedIndex([1, 2, 0.0001], r)]!++
    expect(counts[1]! / counts[0]!).toBeGreaterThan(1.8)
    expect(counts[1]! / counts[0]!).toBeLessThan(2.2)
    expect(counts[2]!).toBeLessThan(20)
  })
})
