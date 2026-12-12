import type { GameView } from '@core/game/view'

export type SoundId = 'yourTurn' | 'voting' | 'exile' | 'gameEnd' | 'timerEnd'

/** Какие звуки сыграть при переходе от prev к next (для участника myId). */
export function soundEvents(prev: GameView | undefined, next: GameView, myId?: string): SoundId[] {
  const out: SoundId[] = []
  const mine = (g: GameView | undefined) =>
    !!g && (g.phase === 'turns' || g.phase === 'justification') && g.turn?.speaker === myId
  if (myId && mine(next) && !mine(prev)) out.push('yourTurn')
  if (!prev) return out
  const voting = (p: string) => p === 'voting' || p === 'revote'
  if (voting(next.phase) && !voting(prev.phase)) out.push('voting')
  const lastSeq = prev.log.at(-1)?.seq ?? 0
  if (next.log.some((e) => e.seq > lastSeq && e.type === 'exiled')) out.push('exile')
  if (next.phase === 'ended' && prev.phase !== 'ended') out.push('gameEnd')
  return out
}
