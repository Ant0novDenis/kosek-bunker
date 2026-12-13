import { beforeAll, describe, expect, it } from 'vitest'
import { gamePack, HOST, newGame, act, P, speaker } from '@core/game/testkit'
import type { GameEvent } from '@core/game/types'
import { viewFor } from '@core/game/view'
import { i18n, initI18n } from '../i18n'
import { describeEvent, isController, loc, secondsLeft } from './gameText'

beforeAll(async () => {
  await initI18n('ru')
})
const t = () => i18n.t.bind(i18n)

describe('gameText', () => {
  it('loc: язык интерфейса, затем английский, затем любой', () => {
    expect(loc({ ru: 'а', en: 'b' }, 'ru')).toBe('а')
    expect(loc({ en: 'b' }, 'ru')).toBe('b')
    expect(loc({ de: 'c' }, 'ru')).toBe('c')
    expect(loc(undefined, 'ru')).toBe('')
  })

  it('isController: ведущий в режиме с ведущим, иначе хост', () => {
    const v = viewFor(newGame(4), { kind: 'spectator' }, gamePack())
    expect(isController(v, { role: 'player', isHost: true })).toBe(true)
    expect(isController(v, { role: 'player', isHost: false })).toBe(false)
    const lv = viewFor(newGame(4, { leaderMode: true }), { kind: 'leader' }, gamePack())
    expect(isController(lv, { role: 'leader', isHost: false })).toBe(true)
    expect(isController(lv, { role: 'player', isHost: true })).toBe(false)
    expect(isController(v, undefined)).toBe(false)
  })

  it('secondsLeft учитывает сдвиг часов сервера и не уходит в минус', () => {
    expect(secondsLeft(undefined, 0, 0)).toBeUndefined()
    expect(secondsLeft(10_000, 4_000, 1_000)).toBe(5)
    expect(secondsLeft(10_000, 9_800, 0)).toBe(1)
    expect(secondsLeft(10_000, 20_000, 0)).toBe(0)
  })

  it('описывает каждый тип события по-русски, с именами и текстами открытых карт', () => {
    let s = act(newGame(4), HOST, { type: 'next' })
    const me = speaker(s)
    s = act(s, P(me), { type: 'reveal', slot: 1 })
    const v = viewFor(s, { kind: 'spectator' }, gamePack())
    const revealed = v.log.find((e) => e.type === 'cardRevealed')!
    const text = describeEvent(revealed, v, t(), 'ru')
    expect(text).toContain(v.players.find((p) => p.id === me)!.name)
    expect(text).toMatch(/Профессия: Профкарта \d+/)

    const samples: GameEvent[] = [
      { seq: 1, at: 0, type: 'gameStarted', players: ['p1'] },
      { seq: 1, at: 0, type: 'roundStarted', round: 2, exiles: 1 },
      { seq: 1, at: 0, type: 'bunkerCardRevealed', card: s.bunker!.cards[0]!.id, round: 1 },
      { seq: 1, at: 0, type: 'turnStarted', player: 'p1', purpose: 'reveal' },
      { seq: 1, at: 0, type: 'turnStarted', player: 'p1', purpose: 'justify' },
      { seq: 1, at: 0, type: 'cardHidden', player: 'p1', slot: 0, category: 'biology' },
      { seq: 1, at: 0, type: 'turnEnded', player: 'p1', skipped: true },
      { seq: 1, at: 0, type: 'turnEnded', player: 'p1', skipped: false },
      { seq: 1, at: 0, type: 'discussionStarted' },
      { seq: 1, at: 0, type: 'votingStarted', revote: true, candidates: ['p1', 'p2'], slots: 1 },
      { seq: 1, at: 0, type: 'votingClosed', counts: { p1: 2, p2: 1 } },
      { seq: 1, at: 0, type: 'tie', candidates: ['p1', 'p2'], slots: 1 },
      { seq: 1, at: 0, type: 'leaderDecided', players: ['p2'] },
      { seq: 1, at: 0, type: 'exiled', players: ['p1', 'p2'], round: 1 },
      { seq: 1, at: 0, type: 'kicked', player: 'p3' },
      { seq: 1, at: 0, type: 'cardEdited', player: 'p1', slot: 0, category: 'biology' },
      { seq: 1, at: 0, type: 'gameEnded', survivors: ['p3', 'p4'] },
      { seq: 1, at: 0, type: 'actionUsed', player: 'p1', card: 'x', targets: ['p2'] },
      { seq: 1, at: 0, type: 'actionUsed', player: 'p1', card: 'x', targets: [] },
      { seq: 1, at: 0, type: 'cardsSwapped', players: ['p1', 'p2'], category: 'biology' },
      { seq: 1, at: 0, type: 'cardReplaced', player: 'p1', category: 'biology' },
      { seq: 1, at: 0, type: 'categoryShuffled', category: 'biology' },
      { seq: 1, at: 0, type: 'immunityGranted', player: 'p1' },
      { seq: 1, at: 0, type: 'doubleVoteGranted', player: 'p1' },
      { seq: 1, at: 0, type: 'voteCancelled' },
      { seq: 1, at: 0, type: 'seatsChanged', seats: 3 },
      { seq: 1, at: 0, type: 'actionCardGiven', player: 'p2' },
      { seq: 1, at: 0, type: 'finalStarted', bunkerSurvived: true, outsideSurvived: false },
      { seq: 1, at: 0, type: 'eventStarted', event: 'fire' },
      { seq: 1, at: 0, type: 'introSet' },
      { seq: 1, at: 0, type: 'eventResolved', event: 'fire', participant: 'p1', success: true },
      { seq: 1, at: 0, type: 'eventResolved', event: 'fire', participant: 'p1', success: false },
    ]
    for (const ev of samples) {
      const out = describeEvent(ev, v, t(), 'ru')
      expect(out, ev.type).toBeTruthy()
      expect(out, ev.type).not.toMatch(/game\.log|\{\{/)
    }
    expect(describeEvent(samples[13]!, v, t(), 'ru')).toBe('Изгнаны: Игрок 1, Игрок 2')
    expect(describeEvent(samples[10]!, v, t(), 'ru')).toBe('Голосование закрыто: Игрок 1 — 2, Игрок 2 — 1')
  })
})
