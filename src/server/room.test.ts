import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gamePack } from '@core/game/testkit'
import { createLogger } from '@shared/log/logger'
import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '@shared/protocol'
import { actorFor, Room, type Connection, type RoomSnapshot } from './room'

type StateMsg = Extract<ServerMessage, { type: 'state' }>

class FakeConn implements Connection {
  msgs: ServerMessage[] = []
  closed?: { code?: number; reason?: string }
  constructor(
    readonly id: string,
    readonly label = 'test',
  ) {}
  send(m: ServerMessage) {
    this.msgs.push(JSON.parse(JSON.stringify(m)))
  }
  close(code?: number, reason?: string) {
    this.closed = { code, reason }
  }
  last<T extends ServerMessage['type']>(type: T) {
    return [...this.msgs].reverse().find((m) => m.type === type) as
      Extract<ServerMessage, { type: T }> | undefined
  }
  get state() {
    return this.last('state') as StateMsg
  }
  clear() {
    this.msgs = []
  }
}

let logLines: string[]
let now: number
let room: Room
let ids: number

function makeRoom() {
  logLines = []
  now = 1_000_000
  ids = 0
  const pack = gamePack()
  room = new Room({
    name: 'Тестовое лобби',
    hostKey: 'HOSTKEY',
    packs: {
      list: () => [{ id: 'gp' }],
      get: (id) => (id === 'gp' ? { pack, images: new Map() } : undefined),
    },
    log: createLogger({ sink: { write: (l) => void logLines.push(l) }, module: 'room', minLevel: 'debug' }),
    now: () => now,
    setTimer: (ms, fn) => {
      const h = setTimeout(fn, ms)
      return () => clearTimeout(h)
    },
    random: () => 0.42,
    newId: () => `m${++ids}`,
    newToken: () => `tok${++ids}`,
  })
}

const send = (c: FakeConn, m: ClientMessage) => room.receive(c.id, JSON.parse(JSON.stringify(m)))
function open(id: string, hello: Partial<Extract<ClientMessage, { type: 'hello' }>> = {}) {
  const c = new FakeConn(id)
  room.connect(c)
  send(c, { type: 'hello', protocol: PROTOCOL_VERSION, ...hello })
  return c
}
function member(id: string, name: string, role: 'player' | 'spectator' = 'player', hello = {}) {
  const c = open(id, hello)
  send(c, { type: 'join', name, role })
  return c
}
/** Хост + n−1 игроков; настройки — пак gp, без таймеров. */
function lobbyWith(n: number) {
  const host = member('c0', 'Хост', 'player', { hostKey: 'HOSTKEY' })
  send(host, {
    type: 'updateSettings',
    patch: { packId: 'gp', timers: { speech: 0, discussion: 0, justification: 0, voting: 0 } },
  })
  const others = Array.from({ length: n - 1 }, (_, i) => member(`c${i + 1}`, `Игрок ${i + 1}`))
  return { host, others, all: [host, ...others] }
}
const memberId = (c: FakeConn) => c.last('welcome')!.memberId!

beforeEach(() => {
  vi.useFakeTimers()
  makeRoom()
})
afterEach(() => vi.useRealTimers())

describe('вход', () => {
  it('hello → welcome и состояние лобби; без hello другие сообщения отклоняются', () => {
    const c = new FakeConn('x')
    room.connect(c)
    send(c, { type: 'join', name: 'A', role: 'player' })
    expect(c.last('error')).toMatchObject({ code: 'helloRequired' })
    send(c, { type: 'hello', protocol: PROTOCOL_VERSION })
    expect(c.last('welcome')).toMatchObject({ protocol: PROTOCOL_VERSION, isHost: false })
    expect(c.state.lobby).toMatchObject({ name: 'Тестовое лобби', phase: 'lobby', members: [] })
  })

  it('другая версия протокола → понятная ошибка и закрытие', () => {
    const c = open('x', { protocol: 999 })
    expect(c.last('error')).toMatchObject({
      code: 'protocolMismatch',
      params: { server: PROTOCOL_VERSION, client: 999 },
    })
    expect(c.closed).toBeDefined()
  })

  it('мусор вместо сообщения → badMessage и предупреждение в логе', () => {
    const c = open('x')
    room.receive('x', { type: 'fly', to: 'moon' })
    room.receive('x', 'строка')
    expect(
      c.msgs.filter((m) => m.type === 'error').every((m) => (m as { code: string }).code === 'badMessage'),
    ).toBe(true)
    expect(logLines.some((l) => l.includes('"warn"') && l.includes('badMessage'))).toBe(true)
  })

  it('join: ник нормализуется, выдаются id и токен', () => {
    const c = member('a', '  Аня  ')
    expect(c.last('welcome')).toMatchObject({ memberId: expect.any(String), token: expect.any(String) })
    expect(c.state.lobby.members).toEqual([
      { id: memberId(c), name: 'Аня', role: 'player', isHost: false, connected: true },
    ])
    expect(c.state.you).toMatchObject({ memberId: memberId(c), role: 'player', isHost: false })
  })

  it('занятый ник → nickTaken с вариантом', () => {
    member('a', 'Аня')
    const b = member('b', 'аня')
    expect(b.last('error')).toMatchObject({ code: 'nickTaken', params: { suggestion: 'аня 2' } })
    expect(b.last('welcome')!.memberId).toBeUndefined()
  })

  it('пустой ник → nick.empty', () => {
    expect(member('a', '   ').last('error')).toMatchObject({ code: 'nick.empty' })
  })

  it('hostKey делает участника хостом; чужой ключ — нет', () => {
    const h = member('h', 'Хост', 'player', { hostKey: 'HOSTKEY' })
    const f = member('f', 'Фейк', 'player', { hostKey: 'WRONG' })
    expect(h.state.you!.isHost).toBe(true)
    expect(f.state.you!.isHost).toBe(false)
  })

  it('не больше 16 игроков и 16 зрителей', () => {
    for (let i = 0; i < 16; i++) member(`p${i}`, `P${i}`)
    expect(member('p16', 'Лишний').last('error')).toMatchObject({ code: 'lobbyFull' })
    for (let i = 0; i < 16; i++) member(`s${i}`, `S${i}`, 'spectator')
    expect(member('s16', 'Лишний зритель', 'spectator').last('error')).toMatchObject({ code: 'lobbyFull' })
  })

  it('отключение помечает участника, возврат по токену — на то же место', () => {
    const a = member('a', 'Аня')
    const token = a.last('welcome')!.token!
    const id = memberId(a)
    const b = member('b', 'Боря')
    room.disconnect('a')
    expect(b.state.lobby.members.find((m) => m.id === id)!.connected).toBe(false)
    const a2 = open('a2', { token })
    expect(a2.last('welcome')).toMatchObject({ memberId: id })
    expect(b.state.lobby.members.find((m) => m.id === id)!.connected).toBe(true)
  })

  it('повторный вход с тем же токеном вытесняет старое подключение', () => {
    const a = member('a', 'Аня')
    const token = a.last('welcome')!.token!
    open('a2', { token })
    expect(a.closed).toBeDefined()
  })
})

describe('лобби: роли и права', () => {
  it('хост назначает ведущего; ведущий не игрок', () => {
    const { host, others } = lobbyWith(5)
    send(host, { type: 'setLeader', member: memberId(others[0]!) })
    const m = host.state.lobby.members.find((x) => x.id === memberId(others[0]!))!
    expect(m.role).toBe('leader')
    expect(host.state.lobby.settings.leaderMode).toBe(true)
    send(host, { type: 'setLeader', member: null })
    expect(host.state.lobby.members.find((x) => x.id === memberId(others[0]!))!.role).toBe('player')
    expect(host.state.lobby.settings.leaderMode).toBe(false)
  })

  it('не хост не может назначать ведущего, кикать и передавать хоста', () => {
    const { others } = lobbyWith(4)
    const p = others[0]!
    send(p, { type: 'setLeader', member: memberId(p) })
    send(p, { type: 'kickMember', member: memberId(others[1]!) })
    send(p, { type: 'transferHost', member: memberId(p) })
    expect(p.msgs.filter((m) => m.type === 'error').map((m) => (m as { code: string }).code)).toEqual([
      'forbidden',
      'forbidden',
      'forbidden',
    ])
  })

  it('участник сам выбирает «играть/смотреть»; хост меняет роль любому', () => {
    const { host, others } = lobbyWith(4)
    send(others[0]!, { type: 'setRole', member: memberId(others[0]!), role: 'spectator' })
    expect(host.state.lobby.members.find((m) => m.id === memberId(others[0]!))!.role).toBe('spectator')
    send(others[0]!, { type: 'setRole', member: memberId(others[1]!), role: 'spectator' })
    expect(others[0]!.last('error')).toMatchObject({ code: 'forbidden' })
    send(host, { type: 'setRole', member: memberId(others[1]!), role: 'spectator' })
    expect(host.state.lobby.members.find((m) => m.id === memberId(others[1]!))!.role).toBe('spectator')
  })

  it('кик из лобби закрывает подключение', () => {
    const { host, others } = lobbyWith(4)
    send(host, { type: 'kickMember', member: memberId(others[2]!) })
    expect(others[2]!.last('kicked')).toBeDefined()
    expect(others[2]!.closed).toBeDefined()
    expect(host.state.lobby.members).toHaveLength(3)
  })

  it('передача хоста', () => {
    const { host, others } = lobbyWith(4)
    send(host, { type: 'transferHost', member: memberId(others[0]!) })
    expect(others[0]!.state.you!.isHost).toBe(true)
    expect(host.state.you!.isHost).toBe(false)
  })

  it('настройки меняют хост и ведущий; неверные — badSettings; неизвестный пак — packNotFound', () => {
    const { host, others } = lobbyWith(4)
    send(others[0]!, { type: 'updateSettings', patch: { votingMode: 'anonymous' } })
    expect(others[0]!.last('error')).toMatchObject({ code: 'forbidden' })
    send(host, { type: 'updateSettings', patch: { votingMode: 'anonymous', timers: { speech: 90 } } })
    expect(host.state.lobby.settings).toMatchObject({
      votingMode: 'anonymous',
      timers: { speech: 90, discussion: 0 },
    })
    send(host, { type: 'updateSettings', patch: { votingMode: 'secret' } })
    expect(host.last('error')).toMatchObject({ code: 'badSettings' })
    send(host, { type: 'updateSettings', patch: { packId: 'nope' } })
    expect(host.last('error')).toMatchObject({ code: 'packNotFound' })
    send(host, { type: 'setLeader', member: memberId(others[0]!) })
    send(others[0]!, { type: 'updateSettings', patch: { tieRule: 'leader' } })
    expect(host.state.lobby.settings.tieRule).toBe('leader')
  })

  it('null в патче сбрасывает настройку к авто', () => {
    const { host } = lobbyWith(4)
    send(host, { type: 'updateSettings', patch: { seats: 3, categories: ['profession'] } })
    expect(host.state.lobby.settings).toMatchObject({ seats: 3, categories: ['profession'] })
    send(host, { type: 'updateSettings', patch: { seats: null, categories: null } })
    expect(host.state.lobby.settings.seats).toBeUndefined()
    expect(host.state.lobby.settings.categories).toBeUndefined()
  })

  it('хост добавляет тестовых игроков-пустышек: они без подключения, считаются игроками, их можно убрать', () => {
    const { host, others } = lobbyWith(2)
    send(host, { type: 'addDummy' })
    send(host, { type: 'addDummy' })
    const dummies = host.state.lobby.members.filter((m) => m.dummy)
    expect(dummies.map((m) => [m.name, m.role, m.connected])).toEqual([
      ['Тестовый 1', 'player', false],
      ['Тестовый 2', 'player', false],
    ])
    expect(host.state.lobby.canStart).toEqual({ ok: true })
    send(others[0]!, { type: 'addDummy' })
    expect(others[0]!.last('error')).toMatchObject({ code: 'forbidden' })
    send(host, { type: 'kickMember', member: dummies[0]!.id })
    expect(host.state.lobby.members.filter((m) => m.dummy)).toHaveLength(1)
    send(host, { type: 'addDummy' }) // имя «Тестовый 1» снова свободно
    expect(host.state.lobby.members.filter((m) => m.dummy).map((m) => m.name)).toEqual(['Тестовый 2', 'Тестовый 1'])
    send(host, { type: 'start' })
    expect(host.state.game!.players.some((p) => p.name === 'Тестовый 2')).toBe(true)
    send(host, { type: 'addDummy' })
    expect(host.last('error')).toMatchObject({ code: 'notInLobby' })
  })

  it('«завершить ход за игрока» у пустышки сначала открывает одну карту — обязательную, если есть', () => {
    const { host } = lobbyWith(1)
    for (let i = 0; i < 3; i++) send(host, { type: 'addDummy' })
    send(host, { type: 'start' })
    send(host, { type: 'action', action: { type: 'next' } })
    const dummyIds = new Set(host.state.lobby.members.filter((m) => m.dummy).map((m) => m.id))
    let checked = 0
    for (let guard = 0; guard < 10 && checked < 3; guard++) {
      const g = host.state.game!
      if (g.phase !== 'turns') break
      const speaker = g.turn!.speaker!
      const must = g.turn!.must
      const before = g.players.find((p) => p.id === speaker)!.cards.filter((c) => c.revealed).length
      send(host, { type: 'action', action: { type: 'next' } })
      if (!dummyIds.has(speaker)) continue
      const opened = host.state.game!.players.find((p) => p.id === speaker)!.cards.filter((c) => c.revealed)
      expect(opened.length).toBe(before + 1)
      if (must.length > 0) expect(opened.map((c) => c.category)).toContain(must[0])
      checked++
    }
    expect(checked).toBe(3)
  })

  it('leaderPick от хоста без ведущего — действие хоста', () => {
    expect(actorFor({ id: 'h', role: 'player', isHost: true }, { type: 'leaderPick', players: [] })).toEqual({ kind: 'host' })
    expect(actorFor({ id: 'a', role: 'player', isHost: false }, { type: 'leaderPick', players: [] })).toEqual({ kind: 'player', id: 'a' })
    expect(actorFor({ id: 'l', role: 'leader', isHost: false }, { type: 'leaderPick', players: [] })).toEqual({ kind: 'leader' })
  })

  it('аватар: при входе и при смене профиля виден всем; неверный — отклоняется', () => {
    const a = new FakeConn('av')
    room.connect(a)
    send(a, { type: 'hello', protocol: PROTOCOL_VERSION })
    send(a, { type: 'join', name: 'Аня', role: 'player', avatar: 'data:image/png;base64,iVBORw0KGgo=' })
    const b = member('b', 'Боря')
    expect(b.state.lobby.members.find((m) => m.name === 'Аня')!.avatar).toBe('data:image/png;base64,iVBORw0KGgo=')
    send(b, { type: 'updateProfile', avatar: 'data:image/jpeg;base64,/9j/4AAQ' })
    expect(a.state.lobby.members.find((m) => m.name === 'Боря')!.avatar).toBe('data:image/jpeg;base64,/9j/4AAQ')
    send(b, { type: 'updateProfile', avatar: 'data:image/svg+xml;base64,PHN2Zz4=' })
    expect(b.last('error')).toMatchObject({ code: 'badAvatar' })
    send(b, { type: 'updateProfile', avatar: null })
    expect(a.state.lobby.members.find((m) => m.name === 'Боря')!.avatar).toBeUndefined()
  })

  it('canStart сообщает, почему нельзя начать', () => {
    const { host } = lobbyWith(3)
    expect(host.state.lobby.canStart).toEqual({
      ok: false,
      code: 'notEnoughPlayers',
      params: { min: 4, have: 3 },
    })
    member('c9', 'Четвёртый')
    expect(host.state.lobby.canStart).toEqual({ ok: true })
  })
})

describe('партия', () => {
  function started(n = 5) {
    const l = lobbyWith(n)
    send(l.host, { type: 'start' })
    return l
  }
  const view = (c: FakeConn) => c.state.game!

  it('старт: у каждого своя проекция, скрытые карты не уходят другим', () => {
    const { all } = started(5)
    for (const c of all) {
      const g = view(c)
      expect(g.phase).toBe('intro')
      const mine = g.players.find((p) => p.id === memberId(c))!
      expect(mine.cards.every((k) => k.card)).toBe(true)
      for (const other of g.players.filter((p) => p.id !== memberId(c)))
        expect(other.cards.every((k) => !k.card)).toBe(true)
    }
  })

  it('не игрок и не хост не может начать; после старта лобби в фазе game', () => {
    const l = lobbyWith(5)
    send(l.others[0]!, { type: 'start' })
    expect(l.others[0]!.last('error')).toMatchObject({ code: 'forbidden' })
    send(l.host, { type: 'start' })
    expect(l.host.state.lobby.phase).toBe('game')
  })

  it('действия игрока: хост ведёт фазы, игрок раскрывает карту в свой ход', () => {
    const { host, all } = started(4)
    send(host, { type: 'action', action: { type: 'next' } })
    const speakerId = view(host).turn!.speaker
    const speaker = all.find((c) => memberId(c) === speakerId)!
    const other = all.find((c) => memberId(c) !== speakerId)!
    send(other, { type: 'action', action: { type: 'reveal', slot: 1 } })
    expect(other.last('error')).toMatchObject({ code: 'notYourTurn', request: 'action' })
    send(speaker, { type: 'action', action: { type: 'reveal', slot: 1 } })
    const seen = view(other).players.find((p) => p.id === speakerId)!.cards[1]!
    expect(seen).toMatchObject({ revealed: true, card: { id: expect.any(String) } })
  })

  it('во время партии новые участники входят только зрителями и не видят скрытого', () => {
    started(4)
    const late = member('late', 'Опоздавший', 'player')
    expect(late.state.you!.role).toBe('spectator')
    expect(late.state.game!.players.every((p) => p.cards.every((k) => !k.card))).toBe(true)
  })

  it('общий экран: без участника, только открытое', () => {
    started(4)
    const screen = open('scr', { screen: true })
    expect(screen.state.you).toBeUndefined()
    expect(screen.state.game!.viewer).toEqual({ kind: 'screen' })
    expect(screen.state.game!.players.every((p) => p.cards.every((k) => !k.card))).toBe(true)
  })

  it('таймер фазы срабатывает и двигает партию (system next)', () => {
    const l = lobbyWith(4)
    send(l.host, {
      type: 'updateSettings',
      patch: { timers: { speech: 10, discussion: 0, justification: 0, voting: 0 } },
    })
    send(l.host, { type: 'start' })
    send(l.host, { type: 'action', action: { type: 'next' } })
    const first = view(l.host).turn!.speaker
    now += 10_000
    vi.advanceTimersByTime(10_000)
    expect(view(l.host).turn!.speaker).not.toBe(first)
  })

  it('голос отключённого: когда все подключённые проголосовали, через disconnectedVoteWait голосование закрывается', () => {
    const l = lobbyWith(4)
    send(l.host, { type: 'updateSettings', patch: { disconnectedVoteWait: 5, quietRounds: 0 } })
    send(l.host, { type: 'start' })
    const h = l.host
    send(h, { type: 'action', action: { type: 'next' } })
    while (view(h).phase === 'turns') send(h, { type: 'action', action: { type: 'next' } })
    send(h, { type: 'action', action: { type: 'next' } }) // обсуждение → голосование
    expect(view(h).phase).toBe('voting')
    const [a, b, c] = l.others
    room.disconnect(c!.id)
    const target = memberId(a!)
    for (const x of [h, b!]) send(x, { type: 'action', action: { type: 'vote', target } })
    send(a!, { type: 'action', action: { type: 'vote', target: memberId(b!) } })
    expect(view(h).phase).toBe('voting')
    now += 5_000
    vi.advanceTimersByTime(5_000)
    expect(view(h).phase).toBe('roundResult')
    expect(view(h).lastResult!.exiled).toEqual([target])
  })

  it('кик игрока во время партии исключает его из партии', () => {
    const { host, others } = started(5)
    send(host, { type: 'kickMember', member: memberId(others[0]!) })
    expect(view(host).players.find((p) => p.id === memberId(others[0]!))!.status).toBe('kicked')
    expect(others[0]!.closed).toBeDefined()
  })

  it('отключённого игрока можно привязать к новому устройству', () => {
    const { host, others } = started(4)
    const lost = others[0]!
    const lostId = memberId(lost)
    room.disconnect(lost.id)
    const fresh = member('fresh', 'Аня с планшета', 'player')
    send(host, { type: 'bindMember', member: memberId(fresh), target: lostId })
    expect(fresh.last('welcome')).toMatchObject({ memberId: lostId, token: expect.any(String) })
    expect(fresh.state.you!.memberId).toBe(lostId)
    expect(
      view(fresh)
        .players.find((p) => p.id === lostId)!
        .cards.every((k) => k.card),
    ).toBe(true)
    expect(host.state.lobby.members.some((m) => m.name === 'Аня с планшета')).toBe(false)
  })

  it('«В лобби» возвращает всех в лобби с прежними ролями', () => {
    const { host, others } = started(4)
    send(others[0]!, { type: 'backToLobby' })
    expect(others[0]!.last('error')).toMatchObject({ code: 'forbidden' })
    send(host, { type: 'backToLobby' })
    expect(host.state.lobby.phase).toBe('lobby')
    expect(host.state.game).toBeUndefined()
    expect(host.state.lobby.members.filter((m) => m.role === 'player')).toHaveLength(4)
  })

  it('ведущий управляет фазами, хост в режиме с ведущим — нет', () => {
    const l = lobbyWith(5)
    const leader = l.others[3]!
    send(l.host, { type: 'setLeader', member: memberId(leader) })
    send(l.host, { type: 'start' })
    expect(view(leader).viewer).toEqual({ kind: 'leader' })
    expect(view(leader).players).toHaveLength(4)
    expect(view(leader).players.every((p) => p.cards.every((k) => k.card))).toBe(true)
    send(l.host, { type: 'action', action: { type: 'next' } })
    expect(l.host.last('error')).toMatchObject({ code: 'forbidden' })
    send(leader, { type: 'action', action: { type: 'next' } })
    expect(view(leader).phase).toBe('turns')
  })

  it('ошибки клиента пишутся в лог хоста с ником', () => {
    const { others } = lobbyWith(4)
    send(others[0]!, { type: 'clientError', report: { kind: 'error', message: 'x is undefined' } })
    expect(
      logLines.some((l) => l.includes('"error"') && l.includes('x is undefined') && l.includes('Игрок 1')),
    ).toBe(true)
  })

  it('summary для объявления в сети', () => {
    lobbyWith(5)
    expect(room.summary()).toEqual({ players: 5, phase: 'lobby' })
  })

  it('ping → pong со временем сервера', () => {
    const c = open('x')
    send(c, { type: 'ping' })
    expect(c.last('pong')).toEqual({ type: 'pong', serverNow: now })
  })

  it('частые сообщения ограничиваются', () => {
    const c = open('x')
    for (let i = 0; i < 100; i++) send(c, { type: 'ping' })
    expect(c.msgs.some((m) => m.type === 'error' && m.code === 'rateLimited')).toBe(true)
  })

  it('пак не читается → packNotFound и запись об ошибке', () => {
    const { host } = lobbyWith(4)
    const spy = vi.spyOn(room.deps.packs, 'get').mockImplementation(() => {
      throw new Error('диск отвалился')
    })
    send(host, { type: 'start' })
    expect(host.last('error')).toMatchObject({ code: 'packNotFound' })
    expect(logLines.some((l) => l.includes('"error"') && l.includes('диск отвалился'))).toBe(true)
    spy.mockRestore()
  })

  it('исключение внутри обработчика → internal и запись об ошибке, комната живёт дальше', () => {
    const { host } = lobbyWith(4)
    const spy = vi.spyOn(room.deps, 'random').mockImplementation(() => {
      throw new Error('ГСЧ сломался')
    })
    send(host, { type: 'start' })
    expect(host.last('error')).toMatchObject({ code: 'internal', request: 'start' })
    expect(
      logLines.some((l) => l.includes('"error"') && l.includes('ГСЧ сломался') && l.includes('Хост')),
    ).toBe(true)
    spy.mockRestore()
    send(host, { type: 'start' })
    expect(host.state.lobby.phase).toBe('game')
  })
})

describe('сохранение и восстановление', () => {
  function restoredRoom(snap: RoomSnapshot, at: number) {
    now = at
    const pack = gamePack()
    room = new Room(
      {
        name: snap.name,
        hostKey: 'NEWKEY',
        packs: { list: () => [{ id: 'gp' }], get: (id) => (id === 'gp' ? { pack, images: new Map() } : undefined) },
        log: createLogger({ sink: { write: (l) => void logLines.push(l) }, module: 'room', minLevel: 'debug' }),
        now: () => now,
        setTimer: (ms, fn) => {
          const h = setTimeout(fn, ms)
          return () => clearTimeout(h)
        },
        random: () => 0.42,
        newId: () => `r${++ids}`,
        newToken: () => `rt${++ids}`,
      },
      snap,
    )
  }

  it('после каждого изменения партии сохраняется снимок; возврат в лобби очищает сохранение', () => {
    const saves: (RoomSnapshot | null)[] = []
    room.onSnapshot = (s) => saves.push(s)
    const { host } = lobbyWith(4)
    expect(saves).toEqual([]) // в лобби без партии не сохраняем
    send(host, { type: 'start' })
    send(host, { type: 'action', action: { type: 'next' } })
    expect(saves.length).toBeGreaterThanOrEqual(2)
    const last = saves.at(-1)!
    expect(last).toMatchObject({ format: 1, name: 'Тестовое лобби', savedAt: now })
    expect(last.game!.phase).toBe('turns')
    expect(last.members.map((m) => m.token).every(Boolean)).toBe(true)
    send(host, { type: 'backToLobby' })
    expect(saves.at(-1)).toBeNull()
  })

  it('восстановление: все офлайн, игрок возвращается по токену на своё место с картами, хост — по ключу', () => {
    let snap!: RoomSnapshot
    room.onSnapshot = (s) => {
      if (s) snap = s
    }
    const { host, others } = lobbyWith(4)
    send(host, { type: 'start' })
    const tokenA = others[0]!.last('welcome')!.token!
    const idA = memberId(others[0]!)
    const handBefore = others[0]!.state.game!.players.find((p) => p.id === idA)!.cards
    const hostToken = host.last('welcome')!.token!

    restoredRoom(JSON.parse(JSON.stringify(snap)), now + 60_000)
    const a = open('a-again', { token: tokenA })
    expect(a.last('welcome')).toMatchObject({ memberId: idA })
    expect(a.state.game!.players.find((p) => p.id === idA)!.cards).toEqual(handBefore)
    expect(a.state.lobby.members.filter((m) => m.connected).map((m) => m.id)).toEqual([idA])
    const h = open('h-again', { token: hostToken, hostKey: 'NEWKEY' })
    expect(h.state.you!.isHost).toBe(true)
    expect(logLines.some((l) => l.includes('восстановлен'))).toBe(true)
  })

  it('окно хоста без токена (потерян при падении) по ключу возвращается на место хоста', () => {
    let snap!: RoomSnapshot
    room.onSnapshot = (s) => {
      if (s) snap = s
    }
    const { host } = lobbyWith(4)
    send(host, { type: 'start' })
    const hostId = memberId(host)
    restoredRoom(JSON.parse(JSON.stringify(snap)), now + 1000)
    const h = open('h-new', { hostKey: 'NEWKEY' })
    expect(h.last('welcome')).toMatchObject({ memberId: hostId, isHost: true })
    expect(h.state.game!.players.find((p) => p.id === hostId)!.cards.every((c) => c.card)).toBe(true)
    const stranger = open('s', { hostKey: 'WRONG' })
    expect(stranger.last('welcome')!.memberId).toBeUndefined()
  })

  it('таймер фазы после восстановления продолжает с того же остатка', () => {
    let snap!: RoomSnapshot
    room.onSnapshot = (s) => {
      if (s) snap = s
    }
    const l = lobbyWith(4)
    send(l.host, { type: 'updateSettings', patch: { timers: { speech: 30, discussion: 0, justification: 0, voting: 0 } } })
    send(l.host, { type: 'start' })
    send(l.host, { type: 'action', action: { type: 'next' } })
    now += 10_000
    send(l.host, { type: 'ping' })
    const speakerBefore = snap.game!.turn!.order[0]
    snap = { ...snap, savedAt: now }
    restoredRoom(JSON.parse(JSON.stringify(snap)), now + 300_000)
    const watcher = open('w', { screen: true })
    expect(watcher.state.game!.deadline).toBe(now + 20_000)
    now += 19_000
    vi.advanceTimersByTime(19_000)
    expect(watcher.state.game!.turn!.speaker).toBe(speakerBefore)
    now += 1_000
    vi.advanceTimersByTime(1_000)
    expect(watcher.state.game!.turn!.speaker).not.toBe(speakerBefore)
  })
})
