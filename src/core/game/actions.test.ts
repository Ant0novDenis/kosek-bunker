import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { applyAction } from './engine'
import { act, actionPack, alive, env, gamePack, HOST, newGame, P, playTurns, speaker, useTestPack, voteAll } from './testkit'
import type { GameState } from './types'
import { viewFor } from './view'

const pack = actionPack()
beforeAll(() => useTestPack(pack))
afterAll(() => useTestPack(gamePack()))

/** Партия, где у игрока p1 карта действия с нужным id в слоте 0. */
function withCard(cardId: string, n = 5, over = {}): GameState {
  const s = newGame(n, { actionCards: { enabled: true, perPlayer: 2 }, ...over }, 1, pack)
  s.players[0]!.actions = [{ id: cardId, used: false }, ...(s.players[0]!.actions ?? []).slice(1)]
  return s
}
const err = (s: GameState, by: string, action: Parameters<typeof applyAction>[2]) => {
  const r = applyAction(s, P(by), action, env())
  if (r.ok) throw new Error('expected error')
  return r.error.code
}
const card = (s: GameState, player: string, category: string) => s.players.find((p) => p.id === player)!.hand.find((c) => c.category === category)!
const toPhase = (s: GameState, phase: string) => {
  if (s.phase === 'intro') s = act(s, HOST, { type: 'next' })
  if (phase === 'turns') return s
  s = playTurns(s)
  if (phase === 'discussion') return s
  return act(s, HOST, { type: 'next' })
}

describe('раздача карт действий', () => {
  it('каждому по perPlayer карт; выключено — без карт', () => {
    const s = newGame(6, { actionCards: { enabled: true, perPlayer: 2 } }, 1, pack)
    expect(s.players.every((p) => p.actions!.length === 2 && p.actions!.every((a) => !a.used))).toBe(true)
    const off = newGame(6, { actionCards: { enabled: false, perPlayer: 2 } }, 1, pack)
    expect(off.players.every((p) => (p.actions ?? []).length === 0)).toBe(true)
  })
  it('если карт в паке меньше, чем нужно, колода повторяется', () => {
    const s = newGame(16, { actionCards: { enabled: true, perPlayer: 3 } }, 1, pack)
    expect(s.players.every((p) => p.actions!.length === 3)).toBe(true)
  })
})

describe('применение', () => {
  it('один раз; только своей картой, в разрешённой фазе, с нужной целью', () => {
    let s = toPhase(withCard('swap'), 'turns')
    expect(err(s, 'p1', { type: 'useAction', index: 0 })).toBe('targetRequired')
    expect(err(s, 'p1', { type: 'useAction', index: 0, target: 'p1' })).toBe('badTarget')
    expect(err(s, 'p1', { type: 'useAction', index: 9, target: 'p2' })).toBe('badSlot')
    s = act(s, P('p1'), { type: 'useAction', index: 0, target: 'p2' })
    expect(s.players[0]!.actions![0]!.used).toBe(true)
    expect(err(s, 'p1', { type: 'useAction', index: 0, target: 'p2' })).toBe('alreadyUsed')
    expect(s.log.find((e) => e.type === 'actionUsed')).toMatchObject({ player: 'p1', card: 'swap', targets: ['p2'] })
    const shield = toPhase(withCard('shield'), 'turns')
    expect(err(shield, 'p1', { type: 'useAction', index: 0 })).toBe('wrongPhase')
  })

  it('swapCategory: обмен профессиями', () => {
    const s0 = toPhase(withCard('swap'), 'turns')
    const [a, b] = [card(s0, 'p1', 'profession').card, card(s0, 'p2', 'profession').card]
    const s = act(s0, P('p1'), { type: 'useAction', index: 0, target: 'p2' })
    expect([card(s, 'p1', 'profession').card, card(s, 'p2', 'profession').card]).toEqual([b, a])
  })

  it('revealCategory: открывает карту цели', () => {
    const s = act(toPhase(withCard('reveal'), 'turns'), P('p1'), { type: 'useAction', index: 0, target: 'p3' })
    expect(card(s, 'p3', 'biology').revealed).toBe(true)
  })

  it('rerollCategory: заменяет карту на неиспользованную из колоды', () => {
    const s0 = toPhase(withCard('reroll'), 'turns')
    const before = card(s0, 'p1', 'profession').card
    const s = act(s0, P('p1'), { type: 'useAction', index: 0 })
    const after = card(s, 'p1', 'profession').card
    expect(after).not.toBe(before)
    expect(s0.players.flatMap((p) => p.hand).some((c) => c.card === after)).toBe(false)
  })

  it('stealCard: забирает карту цели себе, цели — новая', () => {
    const s0 = toPhase(withCard('steal'), 'turns')
    const theirs = card(s0, 'p2', 'profession').card
    const s = act(s0, P('p1'), { type: 'useAction', index: 0, target: 'p2' })
    expect(card(s, 'p1', 'profession').card).toBe(theirs)
    expect(card(s, 'p2', 'profession').card).not.toBe(theirs)
  })

  it('shuffleCategory: перемешивает биологию живых', () => {
    const s0 = toPhase(withCard('shuffle', 8), 'turns')
    const before = s0.players.map((p) => card(s0, p.id, 'biology').card)
    const s = act(s0, P('p1'), { type: 'useAction', index: 0 })
    const after = s.players.map((p) => card(s, p.id, 'biology').card)
    expect([...after].sort()).toEqual([...before].sort())
    expect(after).not.toEqual(before)
  })

  it('immunity: в голосовании против защищённого голосовать нельзя', () => {
    let s = toPhase(withCard('shield'), 'voting')
    s = act(s, P('p1'), { type: 'useAction', index: 0 })
    expect(s.vote!.candidates).not.toContain('p1')
    expect(err(s, 'p2', { type: 'vote', target: 'p1' })).toBe('badTarget')
  })

  it('doubleVote: голос считается за два', () => {
    let s = toPhase(withCard('double'), 'voting')
    s = act(s, P('p1'), { type: 'useAction', index: 0 })
    s = voteAll(s, (v) => (v === 'p1' ? 'p2' : v === 'p2' ? 'p3' : v === 'p3' ? 'p2' : 'p3'))
    expect(s.lastResult!.counts['p2']).toBe(3) // p1 ×2 + p3
  })

  it('cancelVote: голосование начинается заново', () => {
    let s = toPhase(withCard('cancel'), 'voting')
    s = act(s, P('p2'), { type: 'vote', target: 'p3' })
    const step = s.step
    s = act(s, P('p1'), { type: 'useAction', index: 0 })
    expect(s.phase).toBe('voting')
    expect(s.vote!.votes).toEqual({})
    expect(s.step).toBeGreaterThan(step)
  })

  it('changeSeats: мест больше, изгнаний меньше', () => {
    const s0 = toPhase(withCard('moreSeats'), 'turns')
    const s = act(s0, P('p1'), { type: 'useAction', index: 0 })
    expect(s.schedule.seats).toBe(s0.schedule.seats + 1)
    expect(s.schedule.exiles.reduce((a, b) => a + b, 0)).toBe(s0.schedule.exiles.reduce((a, b) => a + b, 0) - 1)
  })

  it('exile: изгоняет цель сразу и учитывается в плане раунда', () => {
    const s0 = toPhase(withCard('exile', 6), 'discussion')
    const s = act(s0, P('p1'), { type: 'useAction', index: 0, target: 'p4' })
    expect(s.players.find((p) => p.id === 'p4')!.status).toBe('exiled')
    expect(s.exiledThisRound).toEqual(['p4'])
  })

  it('giveActionCard: цель получает новую карту действия', () => {
    const s0 = toPhase(withCard('gift'), 'turns')
    const s = act(s0, P('p1'), { type: 'useAction', index: 0, target: 'p2' })
    expect(s.players[1]!.actions!.length).toBe(s0.players[1]!.actions!.length + 1)
  })

  it('revealBunkerCard: открывает следующую карту бункера', () => {
    const s0 = toPhase(withCard('peek'), 'turns')
    const s = act(s0, P('p1'), { type: 'useAction', index: 0 })
    expect(s.bunker!.cards.filter((c) => c.revealed).length).toBe(s0.bunker!.cards.filter((c) => c.revealed).length + 1)
  })
})

describe('проекция карт действий', () => {
  it('свои карты действий видны с текстом, чужие — только количество', () => {
    const s = withCard('swap')
    const v = viewFor(s, { kind: 'player', id: 'p1' }, pack)
    expect(v.myActions![0]).toMatchObject({ index: 0, id: 'swap', used: false, target: 'chosen', title: { ru: 'swap' } })
    expect(v.players.find((p) => p.id === 'p2')!.actionsLeft).toBe(2)
    const other = JSON.stringify(viewFor(s, { kind: 'player', id: 'p2' }, pack))
    const p1Cards = s.players[0]!.actions!.map((a) => a.id)
    for (const id of p1Cards) if (!s.players[1]!.actions!.some((a) => a.id === id)) expect(other).not.toContain(`"${id}"`)
  })
})

describe('финал с угрозами', () => {
  function playToEnd(over = {}): GameState {
    let s = newGame(4, { actionCards: { enabled: false, perPlayer: 0 }, ...over }, 3, pack)
    for (let guard = 0; guard < 50 && s.phase !== 'final' && s.phase !== 'ended'; guard++) {
      if (s.phase === 'turns') s = playTurns(s)
      else if (s.phase === 'voting') {
        const target = alive(s)[0]!
        s = voteAll(s, (v, c) => (v === target ? c.find((x) => x !== target)! : target))
      } else s = act(s, HOST, { type: 'next' })
    }
    return s
  }

  it('после последнего раунда — фаза «финал» с результатами угроз для бункера и снаружи', () => {
    const s = playToEnd()
    expect(s.phase).toBe('final')
    expect(s.final!.threats.map((t) => t.id).sort()).toEqual(['impossible', 'needBunker1', 'needFemale'])
    const impossible = s.final!.threats.find((t) => t.id === 'impossible')!
    expect(impossible).toMatchObject({ bunker: false, outside: false })
    const bunker1 = s.final!.threats.find((t) => t.id === 'needBunker1')!
    expect(bunker1.outside).toBe(false) // снаружи бункера нет
    expect(typeof s.final!.bunkerSurvived).toBe('boolean')
    const ended = act(s, HOST, { type: 'next' })
    expect(ended.phase).toBe('ended')
  })

  it('в финал попадают угрозы, с которыми кто-то из партии мог бы справиться; видно, кто именно', () => {
    const lt = (x: string) => ({ ru: x, en: x })
    const always = (id: string) => ({ id, title: lt(id), text: lt('…'), counter: { type: 'playerCount' as const, min: 1 }, weight: 1 })
    const never = (id: string) => ({ id, title: lt(id), text: lt('…'), counter: { type: 'hasTag' as const, tag: 'nobody-has-this' }, weight: 5 })
    const saved = pack.threats
    pack.threats = [always('a1'), always('a2'), always('a3'), never('n1'), never('n2'), never('n3'), never('n4')]
    try {
      for (let seed = 1; seed <= 8; seed++) {
        let s = newGame(4, { actionCards: { enabled: false, perPlayer: 0 } }, seed, pack)
        for (let guard = 0; guard < 50 && s.phase !== 'final' && s.phase !== 'ended'; guard++) {
          if (s.phase === 'turns') s = playTurns(s)
          else if (s.phase === 'voting') {
            const target = alive(s)[0]!
            s = voteAll(s, (v, c) => (v === target ? c.find((x) => x !== target)! : target))
          } else s = act(s, HOST, { type: 'next' })
        }
        expect(s.final!.threats.map((t) => t.id).sort()).toEqual(['a1', 'a2', 'a3'])
        expect(s.final!.threats[0]!.copers.sort()).toEqual(s.players.map((p) => p.id).sort())
      }
      pack.threats = [always('a1'), never('n1'), never('n2')]
      const s = playToEnd()
      expect(s.final!.threats.map((t) => t.id)).toContain('a1') // своих не хватает — добираем остальными
      expect(s.final!.threats.find((t) => t.id === 'n1')!.copers).toEqual([])
    } finally {
      pack.threats = saved
    }
  })

  it('угрозы выключены — сразу конец', () => {
    expect(playToEnd({ threats: false }).phase).toBe('ended')
  })

  it('проекция финала: тексты угроз и итоговые истории', () => {
    const s = playToEnd()
    const v = viewFor(s, { kind: 'screen' }, pack)
    expect(v.final!.threats[0]).toMatchObject({ title: expect.any(Object), bunker: expect.any(Boolean), outside: expect.any(Boolean) })
    expect(v.final!.story.bunker.ru).toMatch(/Бункер (выжил|погиб)/)
    expect(v.final!.story.outside.ru).toMatch(/Снаружи (выжили|погибли)/)
    expect(v.players.every((p) => p.cards.every((c) => c.card))).toBe(true)
  })
})

describe('устойчивость', () => {
  it('боты с картами действий доигрывают партии до конца', () => {
    for (const seed of [1, 2, 3, 4]) {
      let s = newGame(8, { actionCards: { enabled: true, perPlayer: 2 } }, seed, pack)
      let x = seed
      const rand = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648)
      for (let guard = 0; guard < 3000 && s.phase !== 'ended'; guard++) {
        // иногда кто-то применяет карту действия
        const user = alive(s)[Math.floor(rand() * alive(s).length)]!
        const me = s.players.find((p) => p.id === user)!
        const idx = (me.actions ?? []).findIndex((a) => !a.used)
        if (idx >= 0 && rand() < 0.3) {
          const others = alive(s).filter((id) => id !== user)
          const r = applyAction(s, P(user), { type: 'useAction', index: idx, target: others[Math.floor(rand() * others.length)] }, env())
          if (r.ok) s = r.state
        }
        if (s.phase === 'turns') s = playTurns(s)
        else if (s.phase === 'justification') while (s.phase === 'justification') s = act(s, P(speaker(s)), { type: 'endTurn' })
        else if (s.phase === 'voting' || s.phase === 'revote') s = voteAll(s, (v, c) => c.filter((id) => id !== v)[Math.floor(rand() * Math.max(1, c.length - 1))] ?? c[0]!)
        else s = act(s, HOST, { type: 'next' })
      }
      expect(s.phase).toBe('ended')
    }
  })
})
