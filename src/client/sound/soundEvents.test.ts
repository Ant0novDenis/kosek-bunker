import { describe, expect, it } from 'vitest'
import { act, alive, gamePack, HOST, newGame, playTurns, speaker, voteAll } from '@core/game/testkit'
import type { GameState } from '@core/game/types'
import { viewFor } from '@core/game/view'
import { soundEvents } from './soundEvents'

const pack = gamePack()
const v = (s: GameState, id = 'p1') => viewFor(s, { kind: 'player', id }, pack)

describe('soundEvents', () => {
  it('«твой ход», когда очередь доходит до меня', () => {
    const s = act(newGame(4), HOST, { type: 'next' })
    const me = speaker(s)
    expect(soundEvents(v(newGame(4), me), v(s, me), me)).toContain('yourTurn')
    const other = s.turn!.order.find((id) => id !== me)!
    expect(soundEvents(v(newGame(4), other), v(s, other), other)).not.toContain('yourTurn')
  })

  it('не повторяет звук, пока ход тот же', () => {
    const s = act(newGame(4), HOST, { type: 'next' })
    const me = speaker(s)
    expect(soundEvents(v(s, me), v(s, me), me)).toEqual([])
  })

  it('начало голосования, изгнание, конец партии', () => {
    let s = act(newGame(4), HOST, { type: 'next' })
    s = playTurns(s)
    const before = s
    s = act(s, HOST, { type: 'next' })
    expect(soundEvents(v(before), v(s))).toContain('voting')
    const beforeVote = s
    const target = alive(s)[0]!
    s = voteAll(s, (x, c) => (x === target ? c.find((y) => y !== target)! : target))
    expect(soundEvents(v(beforeVote), v(s))).toContain('exile')
    let e = act(s, HOST, { type: 'next' })
    e = playTurns(e)
    e = act(e, HOST, { type: 'next' })
    const t2 = alive(e)[0]!
    e = voteAll(e, (x, c) => (x === t2 ? c.find((y) => y !== t2)! : t2))
    const beforeEnd = e
    e = act(e, HOST, { type: 'next' })
    expect(soundEvents(v(beforeEnd), v(e))).toContain('gameEnd')
  })

  it('первое состояние (prev нет) — без звуков, кроме моего хода', () => {
    expect(soundEvents(undefined, v(newGame(4)))).toEqual([])
  })
})
