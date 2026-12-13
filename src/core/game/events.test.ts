import { afterEach, describe, expect, it } from 'vitest'
import { applyAction } from './engine'
import { act, env, eventPack, gamePack, HOST, LEADER, newGame, P, useTestPack } from './testkit'
import type { GameState } from './types'
import { viewFor } from './view'

afterEach(() => useTestPack(gamePack()))
function start(mode: Parameters<typeof eventPack>[0], over = {}, seed = 1): GameState {
  const pack = eventPack(mode)
  useTestPack(pack)
  const s = newGame(5, { events: true, ...over }, seed, pack)
  return act(s, over && 'leaderMode' in over ? LEADER : HOST, { type: 'next' })
}
const female = (s: GameState, id: string) => {
  const bio = s.players.find((p) => p.id === id)!.hand.find((c) => c.category === 'biology')!.card
  return Number(bio.slice(3)) % 2 === 1 // в gamePack нечётные id — female (i % 2 === 0 → индекс 0 → bio1)
}

describe('события', () => {
  it('выключены в настройках — раунд начинается с ходов', () => {
    const pack = eventPack('random')
    useTestPack(pack)
    const s = act(newGame(5, { events: false }, 1, pack), HOST, { type: 'next' })
    expect(s.phase).toBe('turns')
  })

  it('случайный участник: сразу проверка и эффекты; «дальше» — к ходам', () => {
    const s = start('random')
    expect(s.phase).toBe('event')
    const ev = s.event!
    expect(ev.id).toBe('trial')
    expect(ev.participant).toBeDefined()
    const ok = female(s, ev.participant!)
    expect(ev.success).toBe(ok)
    if (ok) expect(s.immune).toContain(ev.participant)
    else expect(s.players.find((p) => p.id === ev.participant)!.hand.find((c) => c.category === 'biology')!.revealed).toBe(true)
    expect(s.log.some((e) => e.type === 'eventResolved')).toBe(true)
    const next = act(s, HOST, { type: 'next' })
    expect(next.phase).toBe('turns')
  })

  it('голосование: участник — тот, за кого больше голосов', () => {
    let s = start('vote')
    expect(s.event!.participant).toBeUndefined()
    for (const id of ['p1', 'p2', 'p3', 'p4']) s = act(s, P(id), { type: 'eventVote', target: 'p5' })
    expect(s.event!.participant).toBeUndefined()
    s = act(s, P('p5'), { type: 'eventVote', target: 'p1' })
    expect(s.event!.participant).toBe('p5')
    expect(s.event!.success).toBeDefined()
  })

  it('доброволец: первый вызвавшийся; без добровольцев «дальше» выбирает случайно', () => {
    let s = start('volunteer')
    s = act(s, P('p3'), { type: 'volunteer' })
    expect(s.event!.participant).toBe('p3')
    const r = applyAction(s, P('p4'), { type: 'volunteer' }, env())
    expect(r.ok).toBe(false)
    let s2 = start('volunteer', {}, 2)
    s2 = act(s2, HOST, { type: 'next' })
    expect(s2.phase).toBe('event')
    expect(s2.event!.participant).toBeDefined()
  })

  it('решает ведущий: только ведущий выбирает участника', () => {
    let s = start('leader', { leaderMode: true })
    expect(applyAction(s, P('p1'), { type: 'eventPick', player: 'p2' }, env()).ok).toBe(false)
    s = act(s, LEADER, { type: 'eventPick', player: 'p2' })
    expect(s.event!.participant).toBe('p2')
  })

  it('проекция: событие видно всем, с текстом итога', () => {
    const s = start('random')
    const v = viewFor(s, { kind: 'spectator' }, eventPack('random'))
    expect(v.event).toMatchObject({ title: { ru: 'Испытание' }, participant: s.event!.participant, success: s.event!.success })
    expect(v.event!.resultText!.ru).toMatch(/Справилась|Не справился/)
  })
})
