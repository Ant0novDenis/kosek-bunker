/** Ошибка действия в партии: код для интерфейса и лога, параметры — для текста. */
export class GameError extends Error {
  constructor(
    readonly code: GameErrorCode,
    readonly params: Record<string, string | number> = {},
  ) {
    super(`${code}${Object.keys(params).length ? ' ' + JSON.stringify(params) : ''}`)
    this.name = 'GameError'
  }
}

export const GAME_ERROR_CODES = [
  'notEnoughPlayers',
  'tooManyPlayers',
  'duplicatePlayer',
  'notEnoughCards',
  'unknownCategory',
  'forbidden',
  'wrongPhase',
  'stale',
  'notYourTurn',
  'unknownPlayer',
  'notAlive',
  'badSlot',
  'alreadyRevealed',
  'noRevealsLeft',
  'revealRequired',
  'badTarget',
  'selfVote',
  'badPick',
  'unknownCard',
  'gameOver',
  'targetRequired',
  'alreadyUsed',
] as const
export type GameErrorCode = (typeof GAME_ERROR_CODES)[number]
