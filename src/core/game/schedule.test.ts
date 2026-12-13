import { describe, expect, it } from 'vitest'
import { computeSchedule, rescheduleRemaining } from './schedule'

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)

describe('computeSchedule (авто)', () => {
  it.each([
    [4, 2, [1, 1]],
    [5, 2, [1, 1, 1]],
    [6, 3, [1, 1, 1]],
    [10, 5, [1, 1, 1, 1, 1]],
    [12, 6, [1, 1, 1, 1, 2]],
    [16, 8, [1, 1, 2, 2, 2]],
  ])('N=%i → мест %i, изгнания %j', (n, seats, exiles) => {
    expect(computeSchedule(n)).toEqual({ seats, exiles })
  })

  it('сумма изгнаний всегда N − мест', () => {
    for (let n = 4; n <= 16; n++) {
      const s = computeSchedule(n)
      expect(sum(s.exiles)).toBe(n - s.seats)
    }
  })
})

describe('computeSchedule (вручную)', () => {
  it('ручное число мест', () => {
    expect(computeSchedule(10, { seats: 3 })).toEqual({ seats: 3, exiles: [1, 1, 1, 2, 2] })
  })
  it('ручное число раундов меньше изгнаний', () => {
    expect(computeSchedule(10, { rounds: 2 })).toEqual({ seats: 5, exiles: [2, 3] })
  })
  it('раундов больше изгнаний — первые раунды без изгнаний', () => {
    expect(computeSchedule(4, { rounds: 4 })).toEqual({ seats: 2, exiles: [0, 0, 1, 1] })
  })
  it('неверные значения ограничиваются допустимыми', () => {
    expect(computeSchedule(6, { seats: 0 }).seats).toBe(1)
    expect(computeSchedule(6, { seats: 9 }).seats).toBe(5)
    expect(computeSchedule(6, { rounds: 0 }).exiles).toHaveLength(1)
    expect(computeSchedule(6, { rounds: 99 }).exiles).toHaveLength(10)
  })
})

describe('rescheduleRemaining', () => {
  it('изгнали лишнего — оставшиеся раунды уменьшаются', () => {
    // 10 игроков, 5 мест, [1,1,1,1,1]; после 2-го раунда изгнано 3 (живых 7) → осталось изгнать 2 за 3 раунда
    const s = rescheduleRemaining({ seats: 5, exiles: [1, 2, 1, 1, 1] }, 7, 3)
    expect(s).toEqual({ seats: 5, exiles: [1, 2, 0, 1, 1] })
  })
  it('никого не изгнали — недобор переносится на оставшиеся раунды', () => {
    const s = rescheduleRemaining({ seats: 5, exiles: [0, 1, 1, 1, 1] }, 10, 2)
    expect(s).toEqual({ seats: 5, exiles: [0, 1, 1, 1, 2] })
  })
  it('сменилось число мест', () => {
    const s = rescheduleRemaining({ seats: 5, exiles: [1, 1, 1, 1, 1] }, 8, 3, 6)
    expect(s).toEqual({ seats: 6, exiles: [1, 1, 0, 1, 1] })
  })
  it('живых не больше мест — оставшиеся раунды без изгнаний', () => {
    expect(rescheduleRemaining({ seats: 5, exiles: [1, 1, 1, 1, 1] }, 5, 3).exiles).toEqual([1, 1, 0, 0, 0])
  })
})

describe('раунды без голосования в начале', () => {
  it('добавляются перед раундами с изгнанием; сумма изгнаний та же', () => {
    expect(computeSchedule(5, { quiet: 2 })).toEqual({ seats: 2, exiles: [0, 0, 1, 1, 1], quiet: 2 })
    expect(computeSchedule(10, { quiet: 1, rounds: 3 })).toEqual({ seats: 5, exiles: [0, 1, 2, 2], quiet: 1 })
  })
  it('всего раундов не больше 10', () => {
    const s = computeSchedule(16, { quiet: 5, rounds: 8 })
    expect(s.exiles).toHaveLength(10)
    expect(s.quiet).toBe(2)
    expect(sum(s.exiles)).toBe(8)
  })
  it('пересчёт не переносит изгнания в ещё не сыгранные тихие раунды', () => {
    // 6 игроков, 3 места, [0,0,1,1,1]; в 1-м раунде кикнули одного → живых 5, изгнать 2
    expect(rescheduleRemaining({ seats: 3, exiles: [0, 0, 1, 1, 1], quiet: 2 }, 5, 1)).toEqual({ seats: 3, exiles: [0, 0, 0, 1, 1], quiet: 2 })
    // изгнать больше, чем раундов с голосованием — тихие всё равно пустые
    expect(rescheduleRemaining({ seats: 1, exiles: [0, 0, 1, 1], quiet: 2 }, 6, 1)).toEqual({ seats: 1, exiles: [0, 0, 2, 3], quiet: 2 })
  })
})
