/** Сколько мест и сколько изгонять в каждом раунде. */
export interface Schedule {
  seats: number
  /** exiles[i] — изгнаний в раунде i+1. */
  exiles: number[]
  /** Сколько первых раундов без голосования (игроки только открывают черты). */
  quiet?: number
}

export const MIN_PLAYERS = 4
export const MAX_PLAYERS = 16
export const DEFAULT_MAX_ROUNDS = 5
export const MAX_ROUNDS = 10

/** total поровну на rounds раундов, остаток — в последние. */
function distribute(total: number, rounds: number): number[] {
  const base = Math.floor(total / rounds)
  const rem = total % rounds
  return Array.from({ length: rounds }, (_, i) => base + (i >= rounds - rem ? 1 : 0))
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v)))

/**
 * Авто-расчёт (spec 6.1): мест ⌊N/2⌋, раундов min(5, E), изгнания поровну, остаток — в последние раунды.
 * Ручные seats/rounds переопределяют авто; сумма изгнаний всегда N − seats.
 */
export function computeSchedule(players: number, opts: { seats?: number; rounds?: number; quiet?: number } = {}): Schedule {
  const seats = opts.seats !== undefined ? clamp(opts.seats, 1, players - 1) : Math.floor(players / 2)
  const toExile = players - seats
  const rounds =
    opts.rounds !== undefined ? clamp(opts.rounds, 1, MAX_ROUNDS) : Math.max(1, Math.min(DEFAULT_MAX_ROUNDS, toExile))
  const quiet = clamp(opts.quiet ?? 0, 0, MAX_ROUNDS - rounds)
  const exiles = [...Array<number>(quiet).fill(0), ...distribute(toExile, rounds)]
  return quiet > 0 ? { seats, exiles, quiet } : { seats, exiles }
}

/**
 * Пересчёт оставшихся раундов, когда изгнано больше/меньше плана или изменилось число мест.
 * `fromRound` — номер первого ещё не сыгранного раунда (1-based).
 */
export function rescheduleRemaining(schedule: Schedule, alive: number, fromRound: number, seats = schedule.seats): Schedule {
  const keep = schedule.quiet ? { quiet: schedule.quiet } : {}
  const played = schedule.exiles.slice(0, fromRound - 1)
  const remainingRounds = schedule.exiles.length - played.length
  if (remainingRounds <= 0) return { seats, exiles: [...played], ...keep }
  // Ещё не сыгранные тихие раунды остаются тихими, если после них есть раунды с голосованием.
  const quietLeft = Math.max(0, (schedule.quiet ?? 0) - played.length)
  const zeros = quietLeft < remainingRounds ? quietLeft : 0
  const toExile = Math.max(0, alive - seats)
  return { seats, exiles: [...played, ...Array<number>(zeros).fill(0), ...distribute(toExile, remainingRounds - zeros)], ...keep }
}
