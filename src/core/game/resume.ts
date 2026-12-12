import type { GameState } from './types'

/**
 * Партия восстановлена из сохранения: время, пока хост был недоступен, не съедает таймер.
 * Срок фазы сдвигается так, чтобы осталось столько же, сколько было в момент сохранения.
 */
export function resumeGame(state: GameState, savedAt: number, now: number): GameState {
  if (state.deadline === undefined) return state
  const left = Math.max(MIN_LEFT_MS, state.deadline - savedAt)
  return { ...state, deadline: now + left }
}

/** Минимум времени после восстановления, чтобы игроки успели переподключиться и увидеть фазу. */
const MIN_LEFT_MS = 5000
