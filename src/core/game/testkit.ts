/** Помощники для тестов движка (в приложении не используются). */
import type { Card, Pack } from '../pack/types'
import { applyAction, createGame, type Env } from './engine'
import { GameSettingsSchema, type GameSettings } from './settings'
import type { Actor, GameAction, GameState } from './types'

const mkCards = (prefix: string, title: string, n: number, extra: (i: number) => Partial<Card> = () => ({})): Card[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i + 1}`,
    text: { ru: `${title} ${i + 1}`, en: `${title} EN ${i + 1}` },
    tags: [],
    weight: 1,
    ...extra(i),
  }))

export function gamePack(): Pack {
  return {
    formatVersion: 1,
    id: 'gp',
    version: '1',
    languages: ['ru', 'en'],
    name: { ru: 'Игровой', en: 'Game' },
    catastrophes: [
      { id: 'flood', title: { ru: 'Потоп', en: 'Flood' }, text: { ru: 'Вода', en: 'Water' }, tags: ['water'], weight: 1 },
      { id: 'virus', title: { ru: 'Вирус', en: 'Virus' }, text: { ru: 'Зараза', en: 'Plague' }, tags: [], weight: 1 },
    ],
    bunker: {
      area: { min: 40, max: 120 },
      stay: { min: 6, max: 6 },
      supplies: { min: 3, max: 12 },
      cards: Array.from({ length: 8 }, (_, i) => ({ id: `bk${i + 1}`, text: { ru: `Бункеркарта ${i + 1}`, en: `Bunker card ${i + 1}` }, tags: [], weight: 1 })),
    },
    categories: [
      { id: 'biology', name: { ru: 'Биология', en: 'Biology' }, firstRound: false, perPlayer: 1, cards: mkCards('bio', 'Биокарта', 20, (i) => ({ tags: [i % 2 ? 'male' : 'female'] })) },
      { id: 'profession', name: { ru: 'Профессия', en: 'Profession' }, firstRound: true, perPlayer: 1, cards: mkCards('prof', 'Профкарта', 20) },
      { id: 'fact', name: { ru: 'Факт', en: 'Fact' }, firstRound: false, perPlayer: 2, cards: mkCards('fact', 'Факткарта', 40) },
    ],
  }
}

export const T0 = 1_000_000

export function settings(over: Partial<GameSettings> = {}): GameSettings {
  return { ...GameSettingsSchema.parse({}), ...over }
}

export function newGame(n: number, over: Partial<GameSettings> = {}, seed = 1): GameState {
  return createGame({
    id: 'g1',
    pack: gamePack(),
    players: Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `Игрок ${i + 1}` })),
    settings: settings(over),
    seed,
    now: T0,
  })
}

export const env = (now = T0): Env => ({ pack: gamePack(), now })
export const HOST: Actor = { kind: 'host' }
export const LEADER: Actor = { kind: 'leader' }
export const P = (id: string): Actor => ({ kind: 'player', id })

/** Применить действие; при ошибке — исключение с кодом (для коротких тестов). */
export function act(state: GameState, actor: Actor, action: GameAction, now = T0): GameState {
  const r = applyAction(state, actor, action, env(now))
  if (!r.ok) throw r.error
  return r.state
}

export const speaker = (s: GameState) => s.turn!.order[s.turn!.index]!
export const alive = (s: GameState) => s.players.filter((p) => p.status === 'alive').map((p) => p.id)
export const controller = (s: GameState): Actor => (s.settings.leaderMode ? LEADER : HOST)

/** Пройти все ходы раунда: каждый открывает нужное и завершает ход. */
export function playTurns(s: GameState): GameState {
  while (s.phase === 'turns') {
    const id = speaker(s)
    const hand = () => s.players.find((p) => p.id === id)!.hand
    for (const cat of [...s.turn!.must]) {
      s = act(s, P(id), { type: 'reveal', slot: hand().findIndex((c) => c.category === cat && !c.revealed) })
    }
    while (s.phase === 'turns' && speaker(s) === id && s.turn!.free > 0) {
      const slot = hand().findIndex((c) => !c.revealed)
      if (slot < 0) break
      s = act(s, P(id), { type: 'reveal', slot })
    }
    if (s.phase === 'turns' && speaker(s) === id) s = act(s, P(id), { type: 'endTurn' })
  }
  return s
}

/** Пройти оправдательные речи (каждый говорит и завершает). */
export function playJustifications(s: GameState): GameState {
  while (s.phase === 'justification') s = act(s, P(speaker(s)), { type: 'endTurn' })
  return s
}

/** Все живые голосуют по функции выбора цели. */
export function voteAll(s: GameState, pick: (voter: string, candidates: string[]) => string): GameState {
  for (const voter of alive(s)) {
    if (s.phase !== 'voting' && s.phase !== 'revote') break
    s = act(s, P(voter), { type: 'vote', target: pick(voter, s.vote!.candidates) })
  }
  return s
}
