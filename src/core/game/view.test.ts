import { describe, expect, it } from 'vitest'
import { act, alive, gamePack, HOST, LEADER, newGame, P, playTurns, speaker, voteAll } from './testkit'
import type { GameState } from './types'
import { viewFor, type Viewer } from './view'

const pack = gamePack()
const textOf = (category: string, card: string) =>
  pack.categories.find((c) => c.id === category)!.cards.find((k) => k.id === card)!.text
/** Все скрытые карты других игроков: id и тексты не должны встречаться в проекции. */
function hiddenSecrets(s: GameState, exceptPlayer?: string) {
  return s.players
    .filter((p) => p.id !== exceptPlayer)
    .flatMap((p) => p.hand.filter((c) => !c.revealed))
    .flatMap((c) => [`"${c.card}"`, ...Object.values(textOf(c.category, c.card)).map((t) => JSON.stringify(t))])
}

describe('viewFor', () => {
  const s0 = act(newGame(5), HOST, { type: 'next' })
  const me = speaker(s0)
  const s1 = act(s0, P(me), { type: 'reveal', slot: 1 }) // профессия открыта

  it('игрок видит свои карты целиком, у других — только открытые', () => {
    const v = viewFor(s1, { kind: 'player', id: 'p2' }, pack)
    const mine = v.players.find((p) => p.id === 'p2')!
    expect(mine.cards.every((c) => c.card !== undefined)).toBe(true)
    const speakerView = v.players.find((p) => p.id === me)!
    if (me !== 'p2') {
      expect(speakerView.cards[1]).toMatchObject({ revealed: true, card: { id: expect.any(String), text: expect.any(Object) } })
      expect(speakerView.cards[0]!.card).toBeUndefined()
      expect(speakerView.cards[0]).toMatchObject({ slot: 0, category: 'biology', revealed: false })
    }
  })

  it.each<[string, Viewer, string | undefined]>([
    ['игрок', { kind: 'player', id: 'p3' }, 'p3'],
    ['зритель', { kind: 'spectator' }, undefined],
    ['общий экран', { kind: 'screen' }, undefined],
    ['неизвестный игрок', { kind: 'player', id: 'nobody' }, undefined],
  ])('%s не получает чужих скрытых карт (ни id, ни текста)', (_, viewer, own) => {
    const json = JSON.stringify(viewFor(s1, viewer, pack))
    for (const secret of hiddenSecrets(s1, own)) expect(json).not.toContain(secret)
  })

  it('ведущий видит все карты', () => {
    const v = viewFor(newGame(5, { leaderMode: true }), { kind: 'leader' }, pack)
    expect(v.players.every((p) => p.cards.every((c) => c.card))).toBe(true)
  })

  it('ведущий в режиме без ведущего — как зритель', () => {
    const json = JSON.stringify(viewFor(s1, { kind: 'leader' }, pack))
    for (const secret of hiddenSecrets(s1)) expect(json).not.toContain(secret)
  })

  it('содержит категории пака, раунд, места и очередь хода', () => {
    const v = viewFor(s1, { kind: 'spectator' }, pack)
    expect(v.categories.map((c) => c.id)).toEqual(['biology', 'profession', 'fact'])
    expect(v.categories[0]!.name.ru).toBe('Биология')
    expect(v).toMatchObject({ phase: 'turns', round: 1, totalRounds: 3, seats: 2, exilesThisRound: 1 })
    expect(v.turn).toMatchObject({ speaker: me, purpose: 'reveal', must: [], free: 1 })
    expect(v.turn!.queue).toHaveLength(5)
  })

  it('во время голосования: свой голос виден себе, чужие — только счётчиком', () => {
    let s = playTurns(s1)
    s = act(s, HOST, { type: 'next' })
    s = act(s, P('p1'), { type: 'vote', target: 'p2' })
    s = act(s, P('p3'), { type: 'vote', target: 'p2' })
    const v1 = viewFor(s, { kind: 'player', id: 'p1' }, pack)
    expect(v1.vote).toMatchObject({ votedCount: 2, eligibleCount: 5, myVote: 'p2', slots: 1 })
    expect(v1.players.find((p) => p.id === 'p3')!.hasVoted).toBe(true)
    expect(v1.players.find((p) => p.id === 'p4')!.hasVoted).toBe(false)
    const v4 = viewFor(s, { kind: 'player', id: 'p4' }, pack)
    expect(v4.vote!.myVote).toBeNull()
    expect(JSON.stringify(v4)).not.toContain('"p1":"p2"')
  })

  it('после партии все карты всех игроков открыты для всех', () => {
    let s = newGame(4)
    for (let r = 0; r < 2; r++) {
      s = act(s, HOST, { type: 'next' })
      s = playTurns(s)
      s = act(s, HOST, { type: 'next' })
      const target = alive(s)[0]!
      s = voteAll(s, (v, c) => (v === target ? c.find((x) => x !== target)! : target))
    }
    s = act(s, HOST, { type: 'next' })
    expect(s.phase).toBe('ended')
    const v = viewFor(s, { kind: 'screen' }, pack)
    expect(v.players.every((p) => p.cards.every((c) => c.card))).toBe(true)
    expect(v.survivors).toHaveLength(2)
  })

  it('журнал не содержит id скрытых карт', () => {
    const s = act(newGame(4, { leaderMode: true }), LEADER, { type: 'editCard', player: 'p1', slot: 0, card: 'bio20' })
    const v = viewFor(s, { kind: 'spectator' }, pack)
    expect(JSON.stringify(v.log)).not.toContain('bio20')
  })

  it('не содержит служебного состояния (ГСЧ)', () => {
    const v = viewFor(s1, { kind: 'leader' }, pack) as unknown as Record<string, unknown>
    expect(v.rng).toBeUndefined()
    expect(JSON.stringify(v)).not.toContain('"rng"')
  })
})

describe('viewFor — катастрофа, бункер, подсказки ведущему', () => {
  it('катастрофа видна всем, у бункера — только открытые карты', () => {
    const s = act(newGame(4), HOST, { type: 'next' })
    const v = viewFor(s, { kind: 'spectator' }, pack)
    expect(v.catastrophe).toMatchObject({ id: s.catastrophe, title: expect.any(Object), text: expect.any(Object) })
    expect(v.bunker).toMatchObject({ area: s.bunker!.area, stay: 6, supplies: s.bunker!.supplies, total: 2 })
    expect(v.bunker!.cards).toHaveLength(1)
    const hidden = s.bunker!.cards[1]!.id
    expect(JSON.stringify(v)).not.toContain(`"${hidden}"`)
  })

  it('ведущий видит все карты бункера и списки карт пака для правки', () => {
    const s = newGame(4, { leaderMode: true })
    const v = viewFor(s, { kind: 'leader' }, pack)
    expect(v.bunker!.cards).toHaveLength(2)
    expect(v.leaderOptions!['profession']).toHaveLength(20)
    expect(v.leaderOptions!['profession']![0]).toEqual({ id: 'prof1', text: { ru: 'Профкарта 1', en: 'Профкарта EN 1' } })
    expect(viewFor(s, { kind: 'player', id: 'p1' }, pack).leaderOptions).toBeUndefined()
  })
})

describe('проекция: карты с диапазоном', () => {
  it('в тексте карты — выпавшее число', () => {
    const pack = gamePack()
    for (const k of pack.categories[0]!.cards) k.text = { ru: 'Мужчина, {18-90|год|года|лет}', en: 'Man, {18-90}' }
    const s = newGame(4, {}, 1, pack)
    const owner = s.players[0]!
    const slot = owner.hand.find((c) => c.category === pack.categories[0]!.id)!
    const v = viewFor(s, { kind: 'player', id: owner.id }, pack)
    const shown = v.players.find((p) => p.id === owner.id)!.cards.find((c) => c.slot === owner.hand.indexOf(slot))!.card!.text
    expect(shown.ru).toMatch(new RegExp(`^Мужчина, ${slot.rolls![0]} (год|года|лет)$`))
    expect(shown.en).toBe(`Man, ${slot.rolls![0]}`)
  })
})
