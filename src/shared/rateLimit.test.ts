import { describe, expect, it } from 'vitest'
import { createRateLimiter } from './rateLimit'

describe('createRateLimiter', () => {
  it('разрешает не больше max действий за окно', () => {
    const t = 0
    const rl = createRateLimiter(3, 1000, () => t)
    expect([rl.tryTake(), rl.tryTake(), rl.tryTake(), rl.tryTake()]).toEqual([true, true, true, false])
  })
  it('окно скользящее: старые действия освобождают место', () => {
    let t = 0
    const rl = createRateLimiter(2, 1000, () => t)
    rl.tryTake()
    t = 500
    rl.tryTake()
    t = 999
    expect(rl.tryTake()).toBe(false)
    t = 1000
    expect(rl.tryTake()).toBe(true) // первое действие (t=0) вышло из окна
    expect(rl.tryTake()).toBe(false)
  })
  it('отклонённые попытки не занимают место', () => {
    let t = 0
    const rl = createRateLimiter(1, 100, () => t)
    rl.tryTake()
    for (let i = 0; i < 10; i++) rl.tryTake()
    t = 100
    expect(rl.tryTake()).toBe(true)
  })
})
