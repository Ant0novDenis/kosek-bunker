import type { RngState } from './rng'
import type { Schedule } from './schedule'
import type { GameSettings } from './settings'

export const GAME_STATE_FORMAT = 1

export type Phase =
  | 'intro'
  | 'event'
  | 'turns'
  | 'discussion'
  | 'voting'
  | 'justification'
  | 'revote'
  | 'leaderDecision'
  | 'roundResult'
  | 'final'
  | 'ended'

export interface DealtCard {
  category: string
  card: string
  revealed: boolean
  /** Выпавшие числа для диапазонов в тексте карты ({18-90}). */
  rolls?: number[]
}

export interface PlayerState {
  id: string
  name: string
  status: 'alive' | 'exiled' | 'kicked'
  hand: DealtCard[]
  exiledInRound?: number
  /** Карты действий (id из пака). */
  actions?: { id: string; used: boolean }[]
}

export interface TurnState {
  /** Очередь говорящих (id игроков). */
  order: string[]
  index: number
  purpose: 'reveal' | 'justify'
  /** Категории, которые текущий игрок обязан открыть (1-й раунд). */
  must: string[]
  /** Сколько ещё карт на выбор можно открыть. */
  free: number
}

export interface VoteState {
  candidates: string[]
  votes: Record<string, string>
  /** Сколько изгнать по итогам этого голосования. */
  slots: number
  revote: boolean
}

export interface RoundResult {
  round: number
  exiled: string[]
  counts: Record<string, number>
  /** Только при открытом голосовании. */
  votes?: Record<string, string>
  tie?: string[]
}

export interface GameState {
  format: typeof GAME_STATE_FORMAT
  id: string
  packId: string
  packVersion: string
  settings: GameSettings
  /** Участвующие категории (в порядке пака). */
  categories: string[]
  rng: RngState
  phase: Phase
  /** Растёт при каждой смене фазы/хода: таймерные действия со старым step игнорируются. */
  step: number
  round: number
  schedule: Schedule
  players: PlayerState[]
  /** id катастрофы из пака. */
  catastrophe?: string
  bunker?: { area: number; stay: number; supplies: number; cards: { id: string; revealed: boolean }[] }
  /** Кто начинал текущий раунд. */
  starter?: string
  exiledThisRound: string[]
  turn?: TurnState
  vote?: VoteState
  lastResult?: RoundResult
  /** Срок текущей фазы/хода (мс от эпохи), если включён таймер. */
  deadline?: number
  survivors?: string[]
  /** Колода карт действий для «дать карту действия». */
  actionDeck?: string[]
  /** Защищённые от ближайшего голосования. */
  immune?: string[]
  /** Чей голос в ближайшем голосовании считается за два. */
  doubleVoters?: string[]
  /** Сброшенные карты характеристик ('категория/карта'). */
  discarded?: string[]
  final?: FinalResult
  /** Событие в начале текущего раунда. */
  event?: EventState
  /** Подводка ведущего (или хоста) во вступлении. */
  introText?: string
  log: GameEvent[]
}

export interface EventState {
  id: string
  participant?: string
  success?: boolean
  votes: Record<string, string>
  /** Очередь ходов раунда — начнётся после события. */
  pendingOrder: string[]
}

export interface FinalResult {
  /** copers — игроки, которые в одиночку справились бы с угрозой (своими картами и бункером). */
  threats: { id: string; bunker: boolean; outside: boolean; copers: string[] }[]
  bunkerSurvived: boolean
  outsideSurvived: boolean
}

type Ev<T extends string, P = object> = { seq: number; at: number; type: T } & P

export type GameEvent =
  | Ev<'gameStarted', { players: string[] }>
  | Ev<'roundStarted', { round: number; exiles: number }>
  | Ev<'bunkerCardRevealed', { card: string; round: number }>
  | Ev<'turnStarted', { player: string; purpose: TurnState['purpose'] }>
  | Ev<'cardRevealed', { player: string; slot: number; category: string; card: string; by: 'player' | 'leader' | 'action' }>
  | Ev<'cardHidden', { player: string; slot: number; category: string }>
  | Ev<'turnEnded', { player: string; skipped: boolean }>
  | Ev<'discussionStarted'>
  | Ev<'votingStarted', { revote: boolean; candidates: string[]; slots: number }>
  | Ev<'votingClosed', { counts: Record<string, number>; votes?: Record<string, string> }>
  | Ev<'tie', { candidates: string[]; slots: number }>
  | Ev<'leaderDecided', { players: string[] }>
  | Ev<'exiled', { players: string[]; round: number }>
  | Ev<'kicked', { player: string }>
  | Ev<'cardEdited', { player: string; slot: number; category: string }>
  | Ev<'gameEnded', { survivors: string[] }>
  | Ev<'actionUsed', { player: string; card: string; targets: string[] }>
  | Ev<'cardsSwapped', { players: [string, string]; category: string }>
  | Ev<'cardReplaced', { player: string; category: string }>
  | Ev<'categoryShuffled', { category: string }>
  | Ev<'immunityGranted', { player: string }>
  | Ev<'doubleVoteGranted', { player: string }>
  | Ev<'voteCancelled'>
  | Ev<'seatsChanged', { seats: number }>
  | Ev<'actionCardGiven', { player: string }>
  | Ev<'finalStarted', { bunkerSurvived: boolean; outsideSurvived: boolean }>
  | Ev<'eventStarted', { event: string }>
  | Ev<'introSet'>
  | Ev<'eventResolved', { event: string; participant: string; success: boolean }>

export type GameEventType = GameEvent['type']

/** Кто совершает действие. Хост и ведущий определяются сервером. */
export type Actor = { kind: 'player'; id: string } | { kind: 'leader' } | { kind: 'host' } | { kind: 'system' }

export type GameAction =
  | { type: 'next'; step?: number }
  | { type: 'reveal'; slot: number; player?: string }
  | { type: 'endTurn' }
  | { type: 'vote'; target: string | null }
  | { type: 'leaderPick'; players: string[] }
  | { type: 'kick'; player: string }
  | { type: 'editCard'; player: string; slot: number; card: string }
  | { type: 'setRevealed'; player: string; slot: number; revealed: boolean }
  | { type: 'useAction'; index: number; target?: string }
  | { type: 'eventVote'; target: string }
  | { type: 'volunteer' }
  | { type: 'eventPick'; player: string }
  | { type: 'setIntro'; text: string }
