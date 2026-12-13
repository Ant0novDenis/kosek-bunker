import { isValidAvatar } from '../shared/avatar'
import { applyAction, createGame } from '@core/game/engine'
import { assertDealable } from '@core/game/deal'
import { resumeGame } from '@core/game/resume'
import { GameError } from '@core/game/errors'
import { GameSettingsSchema, type GameSettings } from '@core/game/settings'
import type { Actor, GameAction, GameState } from '@core/game/types'
import { viewFor, type Viewer } from '@core/game/view'
import { nickSuggestion, normalizeNick } from '@core/lobby/nick'
import type { PackBundle } from '@core/pack/archive'
import type { Logger } from '@shared/log/logger'
import {
  ClientMessageSchema,
  PROTOCOL_VERSION,
  type ClientMessage,
  type LobbyView,
  type MemberRole,
  type PackChoice,
  type ServerMessage,
} from '@shared/protocol'
import { createRateLimiter, type RateLimiter } from '@shared/rateLimit'

export interface Connection {
  id: string
  /** Адрес/устройство для лога. */
  label: string
  send(msg: ServerMessage): void
  close(code?: number, reason?: string): void
}

export interface RoomDeps {
  name: string
  /** Секрет, которым окно хоста подтверждает, что оно — хост. */
  hostKey: string
  packs: { list(): { id: string }[]; get(id: string): PackBundle | undefined }
  log: Logger
  now(): number
  /** Таймер; возвращает функцию отмены. */
  setTimer(ms: number, fn: () => void): () => void
  random(): number
  newId(): string
  newToken(): string
}

const MAX_PLAYERS = 16
const MAX_SPECTATORS = 16
const MIN_PLAYERS = 4
const RATE_LIMIT = { max: 40, windowMs: 1000 }
const DISCONNECTED_SPEAKER_GRACE_MS = 30_000

interface MemberRec {
  id: string
  name: string
  role: MemberRole
  isHost: boolean
  token: string
  connId?: string
  dummy?: boolean
  avatar?: string
}

interface ConnRec {
  conn: Connection
  hello: boolean
  screen: boolean
  hostClaim: boolean
  memberId?: string
  limiter: RateLimiter
  limitedAt?: number
}

type Msg<T extends ClientMessage['type']> = Extract<ClientMessage, { type: T }>

class RoomError extends Error {
  constructor(
    readonly code: string,
    readonly params?: Record<string, string | number>,
  ) {
    super(code)
  }
}
const deny = (code: string, params?: Record<string, string | number>): never => {
  throw new RoomError(code, params)
}

/** Всё, что нужно, чтобы поднять партию после перезапуска хоста (spec 11.2). */
export interface RoomSnapshot {
  format: 1
  savedAt: number
  name: string
  settings: GameSettings
  members: { id: string; name: string; role: MemberRole; isHost: boolean; token: string; dummy?: boolean; avatar?: string }[]
  game?: GameState
}

/** Лобби + партия: все сообщения клиентов проходят через комнату. */
export class Room {
  /** Вызывается после каждого изменения, пока идёт партия; null — партии больше нет (сохранение можно удалить). */
  onSnapshot?: (snapshot: RoomSnapshot | null) => void
  private savedGame = false
  private readonly log: Logger
  private readonly conns = new Map<string, ConnRec>()
  private members: MemberRec[] = []
  private settings: GameSettings
  private game?: GameState
  private cancelTimer?: () => void

  constructor(
    readonly deps: RoomDeps,
    restore?: RoomSnapshot,
  ) {
    this.log = deps.log.child('room')
    const first = deps.packs.list()[0]?.id
    this.settings = GameSettingsSchema.parse(first ? { packId: first } : {})
    if (restore) {
      this.settings = restore.settings
      this.members = restore.members.map((m) => ({ ...m }))
      if (restore.game) {
        this.game = resumeGame(restore.game, restore.savedAt, deps.now())
        this.savedGame = true
      }
      this.log.info('партия восстановлена из сохранения', {
        savedAt: new Date(restore.savedAt).toISOString(),
        members: this.members.length,
        phase: this.game?.phase ?? 'lobby',
        round: this.game?.round,
      })
      this.schedule()
    }
  }

  snapshot(): RoomSnapshot {
    return {
      format: 1,
      savedAt: this.deps.now(),
      name: this.deps.name,
      settings: this.settings,
      members: this.members.map(({ id, name, role, isHost, token, dummy, avatar }) => ({ id, name, role, isHost, token, ...(dummy ? { dummy } : {}), ...(avatar ? { avatar } : {}) })),
      ...(this.game ? { game: this.game } : {}),
    }
  }

  connect(conn: Connection): void {
    this.conns.set(conn.id, { conn, hello: false, screen: false, hostClaim: false, limiter: createRateLimiter(RATE_LIMIT.max, RATE_LIMIT.windowMs, this.deps.now) })
    this.log.debug('подключение', { conn: conn.id, from: conn.label })
  }

  /** Сообщение уже разобрано из JSON, но ещё не проверено. */
  receive(connId: string, raw: unknown): void {
    const rec = this.conns.get(connId)
    if (!rec) return
    if (!rec.limiter.tryTake()) {
      const t = this.deps.now()
      if (rec.limitedAt === undefined || t - rec.limitedAt > RATE_LIMIT.windowMs) {
        rec.limitedAt = t
        this.sendError(rec, 'rateLimited')
        this.log.warn('слишком частые сообщения', { conn: connId, from: rec.conn.label })
      }
      return
    }
    const parsed = ClientMessageSchema.safeParse(raw)
    if (!parsed.success) {
      this.log.warn('badMessage: сообщение не прошло проверку', { conn: connId, from: rec.conn.label, raw, issues: parsed.error.issues.slice(0, 5) })
      this.sendError(rec, 'badMessage')
      return
    }
    const msg = parsed.data
    if (msg.type !== 'hello' && !rec.hello) {
      this.sendError(rec, 'helloRequired', undefined, msg.type)
      return
    }
    try {
      this.handle(rec, msg)
    } catch (e) {
      if (e instanceof RoomError) {
        this.sendError(rec, e.code, e.params, msg.type)
        return
      }
      if (e instanceof GameError) {
        this.sendError(rec, e.code, e.params, msg.type)
        return
      }
      this.log.error(`ошибка при обработке ${msg.type}`, { err: e, conn: connId, member: this.memberName(rec), message: msg })
      this.sendError(rec, 'internal', undefined, msg.type)
    }
  }

  /** Кратко для объявления в сети. */
  summary(): { players: number; phase: 'lobby' | 'game' } {
    return { players: this.members.filter((m) => m.role === 'player').length, phase: this.game ? 'game' : 'lobby' }
  }

  disconnect(connId: string): void {
    const rec = this.conns.get(connId)
    if (!rec) return
    this.conns.delete(connId)
    const m = rec.memberId ? this.member(rec.memberId) : undefined
    if (m && m.connId === connId) {
      delete m.connId
      this.log.info('участник отключился', { member: m.name, id: m.id })
      this.afterChange()
    }
  }

  // ───────────────────────── обработка ─────────────────────────

  private handle(rec: ConnRec, msg: ClientMessage) {
    switch (msg.type) {
      case 'hello':
        return this.onHello(rec, msg)
      case 'ping':
        return rec.conn.send({ type: 'pong', serverNow: this.deps.now() })
      case 'clientError': {
        const { err, ...rest } = msg.report
        this.log.child('client').error(`ошибка у клиента: ${msg.report.message}`, { err, member: this.memberName(rec), from: rec.conn.label, ...rest })
        return
      }
      case 'join':
        return this.onJoin(rec, msg)
    }
    const me = this.requireMember(rec)
    switch (msg.type) {
      case 'setRole':
        return this.onSetRole(me, msg)
      case 'setLeader':
        return this.onSetLeader(me, msg)
      case 'kickMember':
        return this.onKick(me, msg)
      case 'transferHost':
        return this.onTransferHost(me, msg)
      case 'bindMember':
        return this.onBind(me, msg)
      case 'updateSettings':
        return this.onSettings(me, msg)
      case 'start':
        return this.onStart(me)
      case 'addDummy':
        return this.onAddDummy(me)
      case 'updateProfile':
        return this.onUpdateProfile(me, msg)
      case 'action':
        return this.onAction(me, msg.action)
      case 'backToLobby':
        return this.onBackToLobby(me)
    }
  }

  private onHello(rec: ConnRec, msg: Msg<'hello'>) {
    if (msg.protocol !== PROTOCOL_VERSION) {
      this.sendError(rec, 'protocolMismatch', { server: PROTOCOL_VERSION, client: msg.protocol }, 'hello')
      this.log.info('несовместимая версия протокола', { from: rec.conn.label, client: msg.protocol })
      rec.conn.close(4000, 'protocol mismatch')
      return
    }
    rec.hello = true
    rec.screen = msg.screen === true
    rec.hostClaim = msg.hostKey !== undefined && msg.hostKey === this.deps.hostKey
    let m = msg.token ? this.members.find((x) => x.token === msg.token) : undefined
    // Окно хоста потеряло токен (например, при аварийном завершении localStorage не успел
    // записаться) — ключ хоста подтверждает, что это оно: возвращаем на место отключённого хоста.
    if (!m && rec.hostClaim && !rec.screen) m = this.members.find((x) => x.isHost && !x.connId)
    if (m && !rec.screen) {
      this.attach(rec, m)
      if (rec.hostClaim) this.makeHost(m)
      this.log.info('участник вернулся', { member: m.name, id: m.id, from: rec.conn.label })
    }
    this.welcome(rec)
    if (m) this.afterChange()
    else this.sendState(rec)
  }

  private onJoin(rec: ConnRec, msg: Msg<'join'>) {
    if (rec.memberId) deny('alreadyMember')
    if (rec.screen) deny('forbidden')
    const nick = normalizeNick(msg.name)
    if (!nick.ok) deny(nick.code)
    const name = nick.ok ? nick.nick : ''
    const suggestion = nickSuggestion(name, this.members.map((m) => m.name))
    if (suggestion) deny('nickTaken', { suggestion })
    const role: MemberRole = this.game ? 'spectator' : msg.role
    const count = (r: MemberRole) => this.members.filter((m) => m.role === r).length
    if (role === 'player' && count('player') >= MAX_PLAYERS) deny('lobbyFull', { max: MAX_PLAYERS })
    if (role === 'spectator' && count('spectator') >= MAX_SPECTATORS) deny('lobbyFull', { max: MAX_SPECTATORS })
    if (msg.avatar !== undefined && !isValidAvatar(msg.avatar)) deny('badAvatar')
    const m: MemberRec = { id: this.deps.newId(), name, role, isHost: false, token: this.deps.newToken(), ...(msg.avatar ? { avatar: msg.avatar } : {}) }
    this.members.push(m)
    this.attach(rec, m)
    if (rec.hostClaim) this.makeHost(m)
    this.log.info('участник вошёл', { member: name, id: m.id, role, host: m.isHost, from: rec.conn.label })
    this.welcome(rec)
    this.afterChange()
  }

  private onUpdateProfile(me: MemberRec, msg: Msg<'updateProfile'>) {
    if (msg.avatar === null) delete me.avatar
    else if (!isValidAvatar(msg.avatar)) deny('badAvatar')
    else me.avatar = msg.avatar
    this.afterChange()
  }

  private onSetRole(me: MemberRec, msg: Msg<'setRole'>) {
    this.requireLobby()
    const target = this.requireTarget(msg.member)
    if (!me.isHost && me.id !== target.id) deny('forbidden')
    if (target.role === msg.role) return
    const count = this.members.filter((m) => m.role === msg.role).length
    if (count >= (msg.role === 'player' ? MAX_PLAYERS : MAX_SPECTATORS)) deny('lobbyFull')
    target.role = msg.role
    this.afterChange()
  }

  private onSetLeader(me: MemberRec, msg: Msg<'setLeader'>) {
    if (!me.isHost) deny('forbidden')
    const current = this.members.find((m) => m.role === 'leader')
    const target = msg.member ? this.requireTarget(msg.member) : undefined
    if (this.game) {
      if (!this.game.settings.leaderMode) deny('forbidden', { reason: 'noLeaderMode' })
      if (!target) deny('forbidden', { reason: 'leaderRequired' })
      if (target && this.game.players.some((p) => p.id === target.id)) deny('forbidden', { reason: 'isPlayer' })
      if (current && current !== target) current.role = 'spectator'
    } else if (current && current !== target) {
      current.role = this.members.filter((m) => m.role === 'player').length < MAX_PLAYERS ? 'player' : 'spectator'
    }
    if (target) target.role = 'leader'
    this.log.info('ведущий назначен', { leader: target?.name ?? null })
    this.afterChange()
  }

  private onKick(me: MemberRec, msg: Msg<'kickMember'>) {
    const target = this.requireTarget(msg.member)
    const isLeader = me.role === 'leader'
    if (!me.isHost && !isLeader) deny('forbidden')
    if (target.id === me.id || (isLeader && !me.isHost && target.isHost)) deny('forbidden')
    if (this.game) {
      if (target.role === 'leader') deny('forbidden', { reason: 'reassignLeaderFirst' })
      const gp = this.game.players.find((p) => p.id === target.id)
      if (gp && gp.status === 'alive') this.applyGame(isLeader ? { kind: 'leader' } : { kind: 'host' }, { type: 'kick', player: target.id })
    }
    this.members = this.members.filter((m) => m !== target)
    const conn = target.connId ? this.conns.get(target.connId) : undefined
    if (conn) {
      conn.conn.send({ type: 'kicked' })
      conn.conn.close(4001, 'kicked')
      this.conns.delete(conn.conn.id)
    }
    this.log.info('участник исключён', { member: target.name, by: me.name })
    this.afterChange()
  }

  private onTransferHost(me: MemberRec, msg: Msg<'transferHost'>) {
    if (!me.isHost) deny('forbidden')
    const target = this.requireTarget(msg.member)
    this.makeHost(target)
    this.log.info('права хоста переданы', { from: me.name, to: target.name })
    this.afterChange()
  }

  private onBind(me: MemberRec, msg: Msg<'bindMember'>) {
    if (!me.isHost && me.role !== 'leader') deny('forbidden')
    const newcomer = this.requireTarget(msg.member)
    const target = this.requireTarget(msg.target)
    if (target.connId || !newcomer.connId || newcomer === target) deny('forbidden', { reason: 'badBind' })
    const rec = this.conns.get(newcomer.connId!)!
    this.members = this.members.filter((m) => m !== newcomer)
    this.attach(rec, target)
    this.log.info('участник привязан к новому устройству', { member: target.name, newcomer: newcomer.name, from: rec.conn.label })
    this.welcome(rec)
    this.afterChange()
  }

  private onSettings(me: MemberRec, msg: Msg<'updateSettings'>) {
    this.requireLobby()
    if (!me.isHost && me.role !== 'leader') deny('forbidden')
    const patch = msg.patch as Record<string, unknown>
    const merged: Record<string, unknown> = { ...this.settings, ...patch }
    // null — «сбросить к авто» (undefined теряется при передаче JSON).
    for (const [key, value] of Object.entries(patch)) if (value === null) delete merged[key]
    for (const key of ['timers', 'actionCards'] as const) {
      if (patch[key] && typeof patch[key] === 'object') merged[key] = { ...this.settings[key], ...(patch[key] as object) }
    }
    const parsed = GameSettingsSchema.safeParse(merged)
    if (!parsed.success) {
      this.log.info('отклонены неверные настройки', { patch, issues: parsed.error.issues.slice(0, 5) })
      return deny('badSettings', { field: String(parsed.error.issues[0]?.path.join('.') ?? '') })
    }
    const pack = this.deps.packs.get(parsed.data.packId)
    if (!pack) deny('packNotFound', { id: parsed.data.packId })
    const unknown = parsed.data.categories?.find((c) => !pack!.pack.categories.some((x) => x.id === c))
    if (unknown) deny('badSettings', { field: 'categories', value: unknown })
    this.settings = parsed.data
    this.afterChange()
  }

  private onStart(me: MemberRec) {
    this.requireLobby()
    if (!me.isHost && me.role !== 'leader') deny('forbidden')
    const can = this.canStart()
    if (!can.ok) deny(can.code, can.params)
    const bundle = this.deps.packs.get(this.settings.packId)!
    const players = this.members.filter((m) => m.role === 'player')
    this.game = createGame({
      id: this.deps.newId(),
      pack: bundle.pack,
      players: players.map((m) => ({ id: m.id, name: m.name })),
      settings: { ...this.settings, leaderMode: this.members.some((m) => m.role === 'leader') },
      seed: Math.floor(this.deps.random() * 2 ** 32),
      now: this.deps.now(),
    })
    this.log.info('партия началась', { game: this.game.id, pack: bundle.pack.id, players: players.length, leader: this.game.settings.leaderMode })
    this.afterChange()
  }

  private onAddDummy(me: MemberRec) {
    if (!me.isHost) deny('forbidden')
    this.requireLobby()
    if (this.members.filter((m) => m.role === 'player').length >= MAX_PLAYERS) deny('lobbyFull', { max: MAX_PLAYERS })
    const taken = this.members.map((m) => m.name.toLocaleLowerCase())
    let n = 1
    while (taken.includes(`тестовый ${n}`)) n++
    this.members.push({ id: this.deps.newId(), name: `Тестовый ${n}`, role: 'player', isHost: false, token: this.deps.newToken(), dummy: true })
    this.log.info('добавлен тестовый игрок', { name: `Тестовый ${n}` })
    this.afterChange()
  }

  private onAction(me: MemberRec, action: GameAction) {
    if (!this.game) deny('notInGame')
    if (action.type === 'next' && this.dummyReveal() && action.step !== undefined) action = { ...action, step: this.game!.step }
    this.applyGame(actorFor(me, action), action)
    this.afterChange()
  }

  private onBackToLobby(me: MemberRec) {
    if (!me.isHost) deny('forbidden')
    if (!this.game) deny('notInGame')
    this.log.info('возврат в лобби', { game: this.game!.id, phase: this.game!.phase })
    delete this.game
    this.afterChange()
  }

  // ───────────────────────── партия ─────────────────────────

  private applyGame(actor: Actor, action: GameAction) {
    const game = this.game!
    const pack = this.deps.packs.get(game.packId)
    if (!pack) deny('packNotFound', { id: game.packId })
    const r = applyAction(game, actor, action, { pack: pack!.pack, now: this.deps.now() })
    if (!r.ok) throw r.error
    this.game = r.state
    for (const ev of r.events) {
      if (ev.type === 'gameEnded' || ev.type === 'exiled' || ev.type === 'kicked') this.log.info(`событие партии: ${ev.type}`, { game: game.id, event: ev })
      else this.log.debug(`событие партии: ${ev.type}`, { game: game.id, event: ev })
    }
  }

  /**
   * Ход пустышки закрывают кнопкой или таймером — пусть она сначала откроет одну карту:
   * обязательную в этом раунде, иначе первую скрытую. Возвращает, открыла ли.
   */
  private dummyReveal(): boolean {
    const g = this.game
    if (!g || g.phase !== 'turns' || !g.turn || g.turn.purpose !== 'reveal') return false
    const id = g.turn.order[g.turn.index]
    if (!id || !this.members.find((m) => m.id === id)?.dummy) return false
    const hand = g.players.find((p) => p.id === id)?.hand ?? []
    const must = g.turn.must[0]
    if (must === undefined && g.turn.free === 0) return false
    const slot = hand.findIndex((c) => !c.revealed && (must === undefined || c.category === must))
    if (slot < 0) return false
    try {
      this.applyGame({ kind: 'player', id }, { type: 'reveal', slot })
      return true
    } catch (e) {
      this.log.debug('пустышка не открыла карту', { err: e })
      return false
    }
  }

  /** Ближайший срок: таймер фазы, ожидание голоса отключённых, пропуск хода отключённого. */
  private schedule() {
    this.cancelTimer?.()
    delete this.cancelTimer
    const g = this.game
    if (!g || g.phase === 'ended') return
    const now = this.deps.now()
    const times: number[] = []
    if (g.deadline !== undefined) times.push(g.deadline)
    const connected = new Set(this.members.filter((m) => m.connId).map((m) => m.id))
    const alive = g.players.filter((p) => p.status === 'alive').map((p) => p.id)
    if ((g.phase === 'voting' || g.phase === 'revote') && g.vote) {
      const votes = g.vote.votes
      const offline = alive.filter((id) => !connected.has(id))
      if (offline.length > 0 && alive.filter((id) => connected.has(id)).every((id) => id in votes)) {
        times.push(now + g.settings.disconnectedVoteWait * 1000)
      }
    }
    if ((g.phase === 'turns' || g.phase === 'justification') && g.turn && g.deadline === undefined) {
      const speaker = g.turn.order[g.turn.index]!
      if (!connected.has(speaker)) times.push(now + DISCONNECTED_SPEAKER_GRACE_MS)
    }
    if (times.length === 0) return
    const step = g.step
    this.cancelTimer = this.deps.setTimer(Math.max(0, Math.min(...times) - now), () => this.onTimer(step))
  }

  private onTimer(step: number) {
    delete this.cancelTimer
    if (!this.game || this.game.step !== step) return
    try {
      this.dummyReveal()
      this.applyGame({ kind: 'system' }, { type: 'next', step: this.game.step })
    } catch (e) {
      if (e instanceof GameError) this.log.debug('таймер: действие не применено', { code: e.code })
      else this.log.error('ошибка при срабатывании таймера', { err: e, step })
    }
    this.afterChange()
  }

  // ───────────────────────── состояние и рассылка ─────────────────────────

  private canStart(): LobbyView['canStart'] {
    const players = this.members.filter((m) => m.role === 'player').length
    if (players < MIN_PLAYERS) return { ok: false, code: 'notEnoughPlayers', params: { min: MIN_PLAYERS, have: players } }
    if (players > MAX_PLAYERS) return { ok: false, code: 'tooManyPlayers', params: { max: MAX_PLAYERS, have: players } }
    const bundle = this.safePack(this.settings.packId)
    if (!bundle) return { ok: false, code: 'packNotFound', params: { id: this.settings.packId } }
    const cats = bundle.pack.categories.map((c) => c.id).filter((id) => !this.settings.categories || this.settings.categories.includes(id))
    try {
      assertDealable(bundle.pack, cats, players)
    } catch (e) {
      if (e instanceof GameError) return { ok: false, code: e.code, params: e.params }
      throw e
    }
    return { ok: true }
  }

  private safePack(id: string): PackBundle | undefined {
    try {
      return this.deps.packs.get(id)
    } catch (e) {
      this.log.error('не удалось получить пак', { id, err: e })
      return undefined
    }
  }

  private packChoices(): PackChoice[] {
    try {
      return this.deps.packs
        .list()
        .map((s) => this.safePack(s.id))
        .filter((b): b is PackBundle => !!b)
        .map(({ pack }) => ({
          id: pack.id,
          name: pack.name,
          languages: pack.languages,
          categories: pack.categories.map((c) => ({ id: c.id, name: c.name })),
          cardCount: pack.categories.reduce((n, c) => n + c.cards.length, 0),
        }))
    } catch (e) {
      this.log.error('не удалось получить список паков', { err: e })
      return []
    }
  }

  private lobbyView(): LobbyView {
    return {
      name: this.deps.name,
      phase: this.game ? 'game' : 'lobby',
      members: this.members.map((m) => ({ id: m.id, name: m.name, role: m.role, isHost: m.isHost, connected: !!m.connId, ...(m.dummy ? { dummy: true } : {}), ...(m.avatar ? { avatar: m.avatar } : {}) })),
      settings: this.game ? this.game.settings : { ...this.settings, leaderMode: this.members.some((m) => m.role === 'leader') },
      packs: this.packChoices(),
      canStart: this.game ? { ok: false, code: 'inGame' } : this.canStart(),
    }
  }

  private sendState(rec: ConnRec, lobby = this.lobbyView()) {
    if (!rec.hello) return
    const m = rec.memberId ? this.member(rec.memberId) : undefined
    const msg: ServerMessage = { type: 'state', lobby, serverNow: this.deps.now() }
    if (m) msg.you = { memberId: m.id, role: m.role, isHost: m.isHost }
    if (this.game) {
      const pack = this.safePack(this.game.packId)
      if (pack) msg.game = viewFor(this.game, this.viewerOf(rec, m), pack.pack)
    }
    rec.conn.send(msg)
  }

  private viewerOf(rec: ConnRec, m?: MemberRec): Viewer {
    if (rec.screen) return { kind: 'screen' }
    if (!m) return { kind: 'spectator' }
    if (m.role === 'leader') return { kind: 'leader' }
    if (this.game?.players.some((p) => p.id === m.id)) return { kind: 'player', id: m.id }
    return { kind: 'spectator' }
  }

  private afterChange() {
    this.schedule()
    this.persist()
    const lobby = this.lobbyView()
    for (const rec of this.conns.values()) this.sendState(rec, lobby)
  }

  private persist() {
    if (!this.onSnapshot) return
    try {
      if (this.game) {
        this.onSnapshot(this.snapshot())
        this.savedGame = true
      } else if (this.savedGame) {
        this.onSnapshot(null)
        this.savedGame = false
      }
    } catch (e) {
      this.log.error('не удалось сохранить состояние партии', { err: e })
    }
  }

  // ───────────────────────── помощники ─────────────────────────

  private welcome(rec: ConnRec) {
    const m = rec.memberId ? this.member(rec.memberId) : undefined
    rec.conn.send({
      type: 'welcome',
      protocol: PROTOCOL_VERSION,
      isHost: m?.isHost ?? false,
      serverNow: this.deps.now(),
      ...(m ? { memberId: m.id, token: m.token } : {}),
    })
  }

  private attach(rec: ConnRec, m: MemberRec) {
    if (m.connId && m.connId !== rec.conn.id) {
      const old = this.conns.get(m.connId)
      if (old) {
        old.conn.close(4002, 'replaced')
        this.conns.delete(m.connId)
      }
    }
    m.connId = rec.conn.id
    rec.memberId = m.id
  }

  private makeHost(m: MemberRec) {
    for (const x of this.members) x.isHost = x === m
  }

  private member(id: string) {
    return this.members.find((m) => m.id === id)
  }

  private requireMember(rec: ConnRec): MemberRec {
    return (rec.memberId ? this.member(rec.memberId) : undefined) ?? deny('notMember')
  }

  private requireTarget(id: string): MemberRec {
    return this.member(id) ?? deny('unknownMember', { id })
  }

  private requireLobby() {
    if (this.game) deny('notInLobby')
  }

  private memberName(rec: ConnRec) {
    return rec.memberId ? this.member(rec.memberId)?.name : undefined
  }

  private sendError(rec: ConnRec, code: string, params?: Record<string, string | number>, request?: string) {
    rec.conn.send({ type: 'error', code, ...(params ? { params } : {}), ...(request ? { request } : {}) })
  }
}

/** Кем выступает участник для данного действия. */
export function actorFor(m: Pick<MemberRec, 'id' | 'role' | 'isHost'>, action: GameAction): Actor {
  const leader = m.role === 'leader'
  switch (action.type) {
    case 'next':
    case 'kick':
      return leader ? { kind: 'leader' } : m.isHost ? { kind: 'host' } : { kind: 'player', id: m.id }
    case 'leaderPick':
    case 'setIntro':
      return leader ? { kind: 'leader' } : m.isHost ? { kind: 'host' } : { kind: 'player', id: m.id }
    case 'reveal':
    case 'eventPick':
    case 'editCard':
    case 'setRevealed':
      return leader ? { kind: 'leader' } : { kind: 'player', id: m.id }
    case 'endTurn':
    case 'vote':
    case 'eventVote':
    case 'volunteer':
    case 'useAction':
      return { kind: 'player', id: m.id }
  }
}
