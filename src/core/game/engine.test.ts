import { describe, expect, it } from 'vitest'
import { defaultSettings } from './settings'
import { applyAction, createGame } from './engine'
import { GameError } from './errors'
import {
  act, alive, controller, env, gamePack, HOST, LEADER, newGame, P, playJustifications, playTurns, settings, speaker, T0, voteAll,
} from './testkit'
import type { Actor, GameAction, GameState } from './types'

const err = (s: GameState, actor: Actor, action: GameAction) => {
  const r = applyAction(s, actor, action, env())
  if (r.ok) throw new Error(`expected error for ${JSON.stringify(action)}`)
  return r.error.code
}
const player = (s: GameState, id: string) => s.players.find((p) => p.id === id)!
/** До голосования первого раунда. */
const toVoting = (s: GameState) => {
  s = act(s, controller(s), { type: 'next' })
  s = playTurns(s)
  return act(s, controller(s), { type: 'next' })
}

describe('createGame', () => {
  it('раздаёт карты и начинает со вступления', () => {
    const s = newGame(5)
    expect(s.phase).toBe('intro')
    expect(s.round).toBe(0)
    expect(s.categories).toEqual(['biology', 'profession', 'fact'])
    expect(s.schedule).toEqual({ seats: 2, exiles: [1, 1, 1] })
    expect(s.players).toHaveLength(5)
    for (const p of s.players) {
      expect(p.status).toBe('alive')
      expect(p.hand).toHaveLength(4)
      expect(p.hand.every((c) => !c.revealed)).toBe(true)
    }
    expect(s.log.map((e) => e.type)).toEqual(['gameStarted'])
  })

  it('состояние полностью сериализуемо в JSON', () => {
    const s = newGame(6)
    expect(JSON.parse(JSON.stringify(s))).toEqual(s)
  })

  it('проверяет число игроков, повторы id, категории и карты', () => {
    const base = { id: 'g', pack: gamePack(), settings: settings(), seed: 1, now: T0 }
    const pl = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `n${i}` }))
    const code = (f: () => unknown) => {
      try {
        f()
      } catch (e) {
        return (e as GameError).code
      }
      return 'ok'
    }
    expect(code(() => createGame({ ...base, players: pl(3) }))).toBe('notEnoughPlayers')
    expect(code(() => createGame({ ...base, players: pl(17) }))).toBe('tooManyPlayers')
    expect(code(() => createGame({ ...base, players: [...pl(4), { id: 'p0', name: 'x' }] }))).toBe('duplicatePlayer')
    expect(code(() => createGame({ ...base, players: pl(4), settings: settings({ categories: ['nope'] }) }))).toBe('unknownCategory')
    const small = gamePack()
    small.categories[0]!.cards = small.categories[0]!.cards.slice(0, 3)
    expect(code(() => createGame({ ...base, pack: small, players: pl(4) }))).toBe('notEnoughCards')
  })

  it('учитывает ручные места и раунды из настроек', () => {
    expect(newGame(10, { seats: 3, rounds: 2 }).schedule).toEqual({ seats: 3, exiles: [3, 4] })
  })
})

describe('управление фазами', () => {
  it('без ведущего фазами управляет хост; с ведущим — ведущий', () => {
    const s = newGame(4)
    expect(err(s, LEADER, { type: 'next' })).toBe('forbidden')
    expect(err(s, P('p1'), { type: 'next' })).toBe('forbidden')
    expect(act(s, HOST, { type: 'next' }).phase).toBe('turns')
    const l = newGame(4, { leaderMode: true })
    expect(err(l, HOST, { type: 'next' })).toBe('forbidden')
    expect(act(l, LEADER, { type: 'next' }).phase).toBe('turns')
  })

  it('таймерное действие системы применяется только к текущему шагу', () => {
    const s = newGame(4)
    expect(err(s, { kind: 'system' }, { type: 'next', step: s.step - 1 })).toBe('stale')
    expect(err(s, { kind: 'system' }, { type: 'next' })).toBe('stale')
    expect(act(s, { kind: 'system' }, { type: 'next', step: s.step }).phase).toBe('turns')
  })

  it('исходное состояние не меняется (чистая функция)', () => {
    const s = newGame(4)
    const snapshot = JSON.stringify(s)
    act(s, HOST, { type: 'next' })
    expect(JSON.stringify(s)).toBe(snapshot)
  })

  it('неудачное действие не меняет состояние и возвращает код', () => {
    const r = applyAction(newGame(4), P('p1'), { type: 'endTurn' }, env())
    expect(r).toEqual({ ok: false, error: expect.any(GameError) })
  })
})

describe('ходы', () => {
  it('раунд 1: очередь по кругу со случайного игрока; обязательна профессия и одна карта на выбор; таймер речи', () => {
    const s = act(newGame(5), HOST, { type: 'next' }, T0 + 5)
    expect(s.phase).toBe('turns')
    expect(s.round).toBe(1)
    expect(s.turn!.order).toHaveLength(5)
    expect(new Set(s.turn!.order).size).toBe(5)
    expect(s.turn!.order[0]).toBe(s.starter)
    expect(s.turn).toMatchObject({ index: 0, purpose: 'reveal', must: ['profession'], free: 1 })
    expect(s.deadline).toBe(T0 + 5 + 60_000)
  })

  it('открывать карты можно только в свой ход и только свои', () => {
    const s = act(newGame(5), HOST, { type: 'next' })
    const other = s.turn!.order[1]!
    expect(err(s, P(other), { type: 'reveal', slot: 0 })).toBe('notYourTurn')
    expect(err(s, P(speaker(s)), { type: 'reveal', slot: 99 })).toBe('badSlot')
  })

  it('лимиты раскрытия в 1-м раунде: свободная карта одна, профессия обязательна', () => {
    let s = act(newGame(5), HOST, { type: 'next' })
    const me = speaker(s)
    // слоты: 0 biology, 1 profession, 2 fact, 3 fact
    s = act(s, P(me), { type: 'reveal', slot: 0 })
    expect(s.turn).toMatchObject({ must: ['profession'], free: 0 })
    expect(err(s, P(me), { type: 'reveal', slot: 2 })).toBe('noRevealsLeft')
    expect(err(s, P(me), { type: 'endTurn' })).toBe('revealRequired')
    expect(err(s, P(me), { type: 'reveal', slot: 0 })).toBe('alreadyRevealed')
    s = act(s, P(me), { type: 'reveal', slot: 1 })
    expect(s.turn).toMatchObject({ must: [], free: 0 })
    const ev = s.log.at(-1)!
    expect(ev).toMatchObject({ type: 'cardRevealed', player: me, slot: 1, category: 'profession', by: 'player' })
    s = act(s, P(me), { type: 'endTurn' })
    expect(speaker(s)).not.toBe(me)
    expect(s.log.at(-2)).toMatchObject({ type: 'turnEnded', player: me, skipped: false })
  })

  it('хост может завершить ход за игрока — оставшиеся раскрытия пропускаются', () => {
    let s = act(newGame(5), HOST, { type: 'next' })
    const me = speaker(s)
    s = act(s, HOST, { type: 'next' })
    expect(speaker(s)).not.toBe(me)
    expect(player(s, me).hand.every((c) => !c.revealed)).toBe(true)
    expect(s.log.find((e) => e.type === 'turnEnded')).toMatchObject({ player: me, skipped: true })
  })

  it('ведущий может открыть карту за игрока', () => {
    let s = act(newGame(5, { leaderMode: true }), LEADER, { type: 'next' })
    const me = speaker(s)
    s = act(s, LEADER, { type: 'reveal', slot: 1, player: me })
    expect(player(s, me).hand[1]!.revealed).toBe(true)
    expect(s.log.at(-1)).toMatchObject({ by: 'leader' })
  })

  it('после последнего хода — обсуждение с таймером; затем голосование', () => {
    let s = act(newGame(4), HOST, { type: 'next' })
    s = playTurns(s)
    expect(s.phase).toBe('discussion')
    expect(s.deadline).toBe(T0 + 180_000)
    s = act(s, HOST, { type: 'next' })
    expect(s.phase).toBe('voting')
    expect(s.vote).toMatchObject({ candidates: alive(s), slots: 1, revote: false, votes: {} })
  })

  it('таймер 0 — без срока', () => {
    const s = act(newGame(4, { timers: { speech: 0, discussion: 0, justification: 0, voting: 0 } }), HOST, { type: 'next' })
    expect(s.deadline).toBeUndefined()
  })

  it('во 2-м раунде — одна карта на выбор, начинает следующий после прошлого начавшего', () => {
    let s = toVoting(newGame(6))
    const starter1 = s.starter!
    const target = alive(s).find((id) => id !== starter1)!
    s = voteAll(s, (v, c) => (v === target ? c.find((x) => x !== target)! : target))
    expect(s.phase).toBe('roundResult')
    s = act(s, HOST, { type: 'next' })
    expect(s.round).toBe(2)
    expect(s.turn).toMatchObject({ must: [], free: 1 })
    const seating = s.players.map((p) => p.id).filter((id) => player(s, id).status === 'alive')
    const idx = s.players.findIndex((p) => p.id === starter1)
    const expected = [...s.players.slice(idx + 1), ...s.players.slice(0, idx + 1)].find((p) => p.status === 'alive')!.id
    expect(s.starter).toBe(expected)
    expect(seating).not.toContain(target)
  })
})

describe('голосование', () => {
  it('нельзя голосовать за себя, за не-кандидата и изгнанным; голос можно сменить и отозвать', () => {
    let s = toVoting(newGame(5))
    expect(err(s, P('p1'), { type: 'vote', target: 'p1' })).toBe('selfVote')
    expect(err(s, P('p1'), { type: 'vote', target: 'zzz' })).toBe('badTarget')
    s = act(s, P('p1'), { type: 'vote', target: 'p2' })
    s = act(s, P('p1'), { type: 'vote', target: 'p3' })
    expect(s.vote!.votes).toEqual({ p1: 'p3' })
    s = act(s, P('p1'), { type: 'vote', target: null })
    expect(s.vote!.votes).toEqual({})
  })

  it('когда проголосовали все — итог: изгнан набравший больше всех, его карты открыты', () => {
    let s = toVoting(newGame(5))
    s = voteAll(s, (v) => (v === 'p2' ? 'p3' : 'p2'))
    expect(s.phase).toBe('roundResult')
    expect(player(s, 'p2')).toMatchObject({ status: 'exiled', exiledInRound: 1 })
    expect(player(s, 'p2').hand.every((c) => c.revealed)).toBe(true)
    expect(s.lastResult).toMatchObject({ round: 1, exiled: ['p2'], counts: { p2: 4, p3: 1 } })
    expect(s.lastResult!.votes).toEqual({ p1: 'p2', p2: 'p3', p3: 'p2', p4: 'p2', p5: 'p2' })
    expect(err(s, P('p2'), { type: 'vote', target: 'p1' })).toBe('wrongPhase')
  })

  it('анонимное голосование — без списка «кто за кого»', () => {
    let s = toVoting(newGame(5, { votingMode: 'anonymous' }))
    s = voteAll(s, (v) => (v === 'p2' ? 'p3' : 'p2'))
    expect(s.lastResult!.votes).toBeUndefined()
    const closed = s.log.find((e) => e.type === 'votingClosed')!
    expect('votes' in closed).toBe(false)
  })

  it('хост закрывает голосование досрочно — не проголосовавшие воздерживаются', () => {
    let s = toVoting(newGame(5))
    s = act(s, P('p1'), { type: 'vote', target: 'p4' })
    s = act(s, HOST, { type: 'next' })
    expect(s.lastResult).toMatchObject({ exiled: ['p4'], counts: { p4: 1 } })
  })

  it('ничья → оправдания → переголосование среди равных', () => {
    let s = toVoting(newGame(4))
    // p1,p2 → p3; p3,p4 → p4? нельзя за себя: p3 → p4, p4 → p3 → p3: 3, p4: 1. Делаем ничью 2:2.
    s = voteAll(s, (v) => ({ p1: 'p3', p2: 'p4', p3: 'p4', p4: 'p3' })[v]!)
    expect(s.phase).toBe('justification')
    expect(s.turn).toMatchObject({ purpose: 'justify' })
    expect(s.turn!.order.sort()).toEqual(['p3', 'p4'])
    expect(s.log.at(-2)).toMatchObject({ type: 'tie', candidates: ['p3', 'p4'], slots: 1 })
    expect(s.deadline).toBe(T0 + 30_000)
    s = playJustifications(s)
    expect(s.phase).toBe('revote')
    expect(s.vote).toMatchObject({ candidates: ['p3', 'p4'], slots: 1, revote: true })
    s = voteAll(s, (v) => (v === 'p3' ? 'p4' : 'p3'))
    expect(s.lastResult!.exiled).toEqual(['p3'])
  })

  it('явный лидер изгоняется, ничья решается только за оставшиеся места', () => {
    // 10 игроков, 2 изгнания в 1-м раунде (ручные раунды)
    let s = toVoting(newGame(10, { rounds: 2, seats: 5 }))
    expect(s.vote!.slots).toBe(2)
    const plan: Record<string, string> = { p1: 'p2', p2: 'p1', p3: 'p1', p4: 'p1', p5: 'p2', p6: 'p3', p7: 'p3', p8: 'p1', p9: 'p2', p10: 'p3' }
    s = voteAll(s, (v) => plan[v]!) // p1: 4, p2: 3, p3: 3
    expect(s.phase).toBe('justification')
    expect(s.turn!.order.sort()).toEqual(['p2', 'p3'])
    s = playJustifications(s)
    expect(s.vote).toMatchObject({ candidates: ['p2', 'p3'], slots: 1 })
    s = voteAll(s, (v) => (v === 'p2' ? 'p3' : 'p2'))
    expect(s.lastResult!.exiled.sort()).toEqual(['p1', 'p2'])
  })

  const toRevoteTie = (over: Parameters<typeof newGame>[1]) => {
    let s = toVoting(newGame(4, over))
    const ctl = controller(s)
    s = voteAll(s, (v) => ({ p1: 'p3', p2: 'p4', p3: 'p4', p4: 'p3' })[v]!)
    s = playJustifications(s)
    s = voteAll(s, (v) => ({ p1: 'p3', p2: 'p4', p3: 'p4', p4: 'p3' })[v]!)
    return { s, ctl }
  }

  it('повторная ничья, правило «всех» — изгоняются все равные, расписание уменьшается', () => {
    const { s } = toRevoteTie({ tieRule: 'all' })
    expect(s.lastResult!.exiled.sort()).toEqual(['p3', 'p4'])
    expect(alive(s)).toHaveLength(2)
    const next = act(s, HOST, { type: 'next' })
    expect(next.phase).toBe('ended') // мест 2, живых 2
    expect(next.survivors!.sort()).toEqual(['p1', 'p2'])
  })

  it('повторная ничья, правило «никого» — никто не изгнан, недобор переносится', () => {
    const { s } = toRevoteTie({ tieRule: 'none' })
    expect(s.lastResult!.exiled).toEqual([])
    expect(s.schedule.exiles).toEqual([1, 2])
  })

  it('повторная ничья, правило «решает ведущий» — ведущий выбирает', () => {
    const { s } = toRevoteTie({ tieRule: 'leader', leaderMode: true })
    expect(s.phase).toBe('leaderDecision')
    expect(err(s, HOST, { type: 'leaderPick', players: ['p3'] })).toBe('forbidden')
    expect(err(s, LEADER, { type: 'leaderPick', players: ['p3', 'p4'] })).toBe('badPick')
    expect(err(s, LEADER, { type: 'leaderPick', players: ['p1'] })).toBe('badPick')
    const r = act(s, LEADER, { type: 'leaderPick', players: ['p4'] })
    expect(r.lastResult!.exiled).toEqual(['p4'])
    expect(r.log.some((e) => e.type === 'leaderDecided')).toBe(true)
  })

  it('правило «решает ведущий» без ведущего — решает хост', () => {
    const { s } = toRevoteTie({ tieRule: 'leader' })
    expect(s.phase).toBe('leaderDecision')
    expect(err(s, P('p1'), { type: 'leaderPick', players: ['p3'] })).toBe('forbidden')
    const r = act(s, HOST, { type: 'leaderPick', players: ['p3'] })
    expect(r.lastResult!.exiled).toEqual(['p3'])
  })

  it('по умолчанию повторную ничью решает ведущий (или хост)', () => {
    expect(newGame(4).settings.tieRule).toBe('leader')
  })
})

describe('раунды без голосования', () => {
  it('по умолчанию первые 2 раунда без изгнания: после обсуждения — сразу итог раунда', () => {
    expect(defaultSettings().quietRounds).toBe(2)
    let s = newGame(5, { quietRounds: 2 })
    expect(s.schedule.exiles).toEqual([0, 0, 1, 1, 1])
    for (let r = 1; r <= 2; r++) {
      s = playTurns(act(s, HOST, { type: r === 1 ? 'next' : 'next' }))
      expect(s.phase).toBe('discussion')
      s = act(s, HOST, { type: 'next' })
      expect(s.phase).toBe('roundResult')
      expect(s.lastResult!.exiled).toEqual([])
      expect(alive(s)).toHaveLength(5)
    }
    s = playTurns(act(s, HOST, { type: 'next' }))
    s = act(s, HOST, { type: 'next' })
    expect(s.phase).toBe('voting')
    expect(s.round).toBe(3)
  })
  it('кик в тихом раунде не делает его раундом с голосованием', () => {
    let s = act(newGame(6, { quietRounds: 2 }), HOST, { type: 'next' })
    s = act(s, HOST, { type: 'kick', player: 'p6' })
    expect(s.schedule.exiles.slice(0, 2)).toEqual([0, 0])
  })
})

describe('конец партии', () => {
  it('после последнего раунда — итог, выживших столько, сколько мест', () => {
    let s = newGame(4)
    for (let r = 0; r < 2; r++) {
      s = toVoting(s)
      const target = alive(s)[0]!
      s = voteAll(s, (v, c) => (v === target ? c.find((x) => x !== target)! : target))
      s = act(s, HOST, { type: 'next' })
    }
    expect(s.phase).toBe('ended')
    expect(s.survivors).toHaveLength(2)
    expect(s.log.at(-1)).toMatchObject({ type: 'gameEnded' })
    expect(err(s, HOST, { type: 'next' })).toBe('gameOver')
  })
})

describe('кик и правка карт', () => {
  it('кик говорящего передаёт ход следующему и пересчитывает расписание', () => {
    let s = act(newGame(6), HOST, { type: 'next' })
    const me = speaker(s)
    const nextSpeaker = s.turn!.order[1]
    s = act(s, HOST, { type: 'kick', player: me })
    expect(player(s, me).status).toBe('kicked')
    expect(speaker(s)).toBe(nextSpeaker)
    expect(s.schedule.exiles.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(3)
    expect(err(s, P('p1'), { type: 'kick', player: 'p2' })).toBe('forbidden')
  })

  it('кик во время голосования убирает голоса за и от кикнутого', () => {
    let s = toVoting(newGame(5))
    s = act(s, P('p1'), { type: 'vote', target: 'p2' })
    s = act(s, P('p2'), { type: 'vote', target: 'p3' })
    s = act(s, HOST, { type: 'kick', player: 'p2' })
    expect(s.vote!.votes).toEqual({})
    expect(s.vote!.candidates).not.toContain('p2')
  })

  it('если живых не больше мест — партия заканчивается', () => {
    let s = act(newGame(4), HOST, { type: 'next' })
    s = act(s, HOST, { type: 'kick', player: 'p1' })
    s = act(s, HOST, { type: 'kick', player: 'p2' })
    expect(s.phase).toBe('ended')
    expect(s.survivors!.sort()).toEqual(['p3', 'p4'])
  })

  it('ведущий меняет карту; событие не раскрывает новую карту', () => {
    let s = newGame(4, { leaderMode: true })
    expect(err(s, HOST, { type: 'editCard', player: 'p1', slot: 1, card: 'prof20' })).toBe('forbidden')
    expect(err(s, LEADER, { type: 'editCard', player: 'p1', slot: 1, card: 'bio1' })).toBe('unknownCard')
    const used = s.players.flatMap((p) => p.hand).find((c) => c.category === 'profession')!.card
    const free = Array.from({ length: 20 }, (_, i) => `prof${i + 1}`).find((id) => !s.players.some((p) => p.hand.some((c) => c.card === id)))!
    s = act(s, LEADER, { type: 'editCard', player: 'p1', slot: 1, card: free })
    expect(player(s, 'p1').hand[1]!.card).toBe(free)
    expect(JSON.stringify(s.log.at(-1))).not.toContain(free)
    expect(used).toBeTruthy()
  })

  it('ведущий открывает и скрывает карту', () => {
    let s = newGame(4, { leaderMode: true })
    s = act(s, LEADER, { type: 'setRevealed', player: 'p2', slot: 0, revealed: true })
    expect(player(s, 'p2').hand[0]!.revealed).toBe(true)
    s = act(s, LEADER, { type: 'setRevealed', player: 'p2', slot: 0, revealed: false })
    expect(player(s, 'p2').hand[0]!.revealed).toBe(false)
    expect(s.log.at(-1)).toMatchObject({ type: 'cardHidden', player: 'p2', slot: 0 })
  })
})

describe('партии ботами', () => {
  const runBots = (n: number, tieRule: 'all' | 'none' | 'leader', seed: number) => {
    let s = newGame(n, { tieRule, leaderMode: tieRule === 'leader' }, seed)
    let x = seed
    const rand = () => ((x = (x * 1103515245 + 12345) % 2147483648) / 2147483648)
    for (let guard = 0; guard < 5000 && s.phase !== 'ended'; guard++) {
      const ctl = controller(s)
      switch (s.phase) {
        case 'turns':
          s = playTurns(s)
          break
        case 'justification':
          s = playJustifications(s)
          break
        case 'voting':
        case 'revote':
          s = voteAll(s, (v, c) => {
            const options = c.filter((id) => id !== v)
            return options[Math.floor(rand() * options.length)]!
          })
          break
        case 'leaderDecision':
          s = act(s, LEADER, { type: 'leaderPick', players: s.vote!.candidates.slice(0, s.vote!.slots) })
          break
        default:
          s = act(s, ctl, { type: 'next' })
      }
      expect(JSON.parse(JSON.stringify(s))).toEqual(s)
    }
    return s
  }

  it.each([4, 10, 16])('%i игроков: партия доходит до конца при любом правиле ничьей', (n) => {
    for (const rule of ['all', 'none', 'leader'] as const) {
      for (const seed of [1, 2, 3]) {
        const s = runBots(n, rule, seed)
        expect(s.phase).toBe('ended')
        expect(s.survivors!.length).toBeGreaterThanOrEqual(1)
        if (rule === 'leader') expect(s.survivors).toHaveLength(Math.floor(n / 2))
        const seqs = s.log.map((e) => e.seq)
        expect(seqs).toEqual(seqs.map((_, i) => i + 1))
      }
    }
  })
})

describe('катастрофа и бункер', () => {
  it('при создании выбираются катастрофа, параметры бункера в диапазонах и карты бункера по числу раундов', () => {
    const s = newGame(5)
    expect(['flood', 'virus']).toContain(s.catastrophe)
    expect(s.bunker!.area).toBeGreaterThanOrEqual(40)
    expect(s.bunker!.area).toBeLessThanOrEqual(120)
    expect(s.bunker!.stay).toBe(6)
    expect(s.bunker!.cards).toHaveLength(s.schedule.exiles.length)
    expect(new Set(s.bunker!.cards.map((c) => c.id)).size).toBe(s.bunker!.cards.length)
    expect(s.bunker!.cards.every((c) => !c.revealed)).toBe(true)
  })

  it('в начале каждого раунда открывается следующая карта бункера', () => {
    let s = act(newGame(4), HOST, { type: 'next' })
    expect(s.bunker!.cards.map((c) => c.revealed)).toEqual([true, false])
    const ev = s.log.find((e) => e.type === 'bunkerCardRevealed')
    expect(ev).toMatchObject({ card: s.bunker!.cards[0]!.id, round: 1 })
    s = playTurns(s)
    s = act(s, HOST, { type: 'next' })
    const target = alive(s)[0]!
    s = voteAll(s, (v, c) => (v === target ? c.find((x) => x !== target)! : target))
    s = act(s, HOST, { type: 'next' })
    expect(s.bunker!.cards.map((c) => c.revealed)).toEqual([true, true])
  })

  it('пак без катастроф и бункера — партия без них', () => {
    const pack = gamePack()
    delete pack.catastrophes
    delete pack.bunker
    const s = createGame({ id: 'g', pack, players: Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, name: `n${i}` })), settings: settings(), seed: 1, now: T0 })
    expect(s.catastrophe).toBeUndefined()
    expect(s.bunker).toBeUndefined()
    expect(applyAction(s, HOST, { type: 'next' }, { pack, now: T0 }).ok).toBe(true)
  })
})
