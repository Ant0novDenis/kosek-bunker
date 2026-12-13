import { describe, expect, it } from 'vitest'
import { applyAction } from './engine'
import { act, env, gamePack, HOST, LEADER, newGame, P } from './testkit'
import { viewFor } from './view'

describe('вступление: подводка ведущего', () => {
  it('ведущий пишет подводку во вступлении — видят все', () => {
    let s = newGame(4, { leaderMode: true })
    expect(s.phase).toBe('intro')
    s = act(s, LEADER, { type: 'setIntro', text: '  Сирены выли всю ночь…  ' })
    expect(s.introText).toBe('Сирены выли всю ночь…')
    expect(viewFor(s, { kind: 'player', id: 'p2' }, gamePack()).introText).toBe('Сирены выли всю ночь…')
    expect(s.log.some((e) => e.type === 'introSet')).toBe(true)
  })

  it('без ведущего пишет хост; игроки не могут; пустой текст убирает подводку', () => {
    let s = newGame(4)
    expect(applyAction(s, P('p1'), { type: 'setIntro', text: 'x' }, env()).ok).toBe(false)
    s = act(s, HOST, { type: 'setIntro', text: 'Начинаем' })
    expect(s.introText).toBe('Начинаем')
    s = act(s, HOST, { type: 'setIntro', text: '   ' })
    expect(s.introText).toBeUndefined()
  })

  it('после вступления менять нельзя; слишком длинный текст обрезается до 2000', () => {
    let s = act(newGame(4), HOST, { type: 'setIntro', text: 'я'.repeat(2500) })
    expect(s.introText).toHaveLength(2000)
    s = act(s, HOST, { type: 'next' })
    const r = applyAction(s, HOST, { type: 'setIntro', text: 'поздно' }, env())
    expect(r.ok).toBe(false)
  })
})
