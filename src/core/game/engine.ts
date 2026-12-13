import { hasRanges, rollRanges } from '../pack/textTemplate'
import { evaluateCondition, type HeldCard } from '../pack/conditions'
import type { Effect, Pack } from '../pack/types'
import { dealHands } from './deal'
import { GameError } from './errors'
import { createRng, seedRng, shuffle, weightedIndex, type Rng } from './rng'
import { computeSchedule, MAX_PLAYERS, MIN_PLAYERS } from './schedule'
import type { GameSettings } from './settings'
import { GAME_STATE_FORMAT, type Actor, type DealtCard, type GameAction, type GameEvent, type GameState, type Phase, type PlayerState } from './types'

export interface CreateGameParams {
  id: string
  pack: Pack
  players: { id: string; name: string }[]
  settings: GameSettings
  seed: number
  now: number
}

export interface Env {
  pack: Pack
  now: number
}

export type ApplyResult = { ok: true; state: GameState; events: GameEvent[] } | { ok: false; error: GameError }

/** Новая партия в фазе «Вступление» с розданными картами. Бросает GameError при неверных параметрах. */
export function createGame(p: CreateGameParams): GameState {
  const n = p.players.length
  if (n < MIN_PLAYERS) throw new GameError('notEnoughPlayers', { min: MIN_PLAYERS, have: n })
  if (n > MAX_PLAYERS) throw new GameError('tooManyPlayers', { max: MAX_PLAYERS, have: n })
  const ids = p.players.map((x) => x.id)
  const dup = ids.find((id, i) => ids.indexOf(id) !== i)
  if (dup !== undefined) throw new GameError('duplicatePlayer', { id: dup })

  const wanted = p.settings.categories
  if (wanted) {
    const unknown = wanted.find((id) => !p.pack.categories.some((c) => c.id === id))
    if (unknown !== undefined) throw new GameError('unknownCategory', { category: unknown })
  }
  const categories = p.pack.categories.map((c) => c.id).filter((id) => !wanted || wanted.includes(id))

  const rng = createRng(seedRng(p.seed))
  const { hands } = dealHands(p.pack, categories, ids, rng)
  const schedule = computeSchedule(n, {
    ...(p.settings.seats !== undefined ? { seats: p.settings.seats } : {}),
    ...(p.settings.rounds !== undefined ? { rounds: p.settings.rounds } : {}),
    quiet: p.settings.quietRounds,
  })
  const world = pickWorld(p.pack, schedule.exiles.length, rng)
  const actionIds = p.settings.actionCards.enabled ? (p.pack.actionCards ?? []).map((a) => a.id) : []
  const perPlayer = actionIds.length ? p.settings.actionCards.perPlayer : 0
  let actionDeck: string[] = []
  const drawAction = () => {
    if (actionDeck.length === 0) actionDeck = shuffle(actionIds, rng)
    return actionDeck.pop()!
  }
  const dealtActions = Object.fromEntries(ids.map((id) => [id, Array.from({ length: perPlayer }, () => ({ id: drawAction(), used: false }))]))
  const state: GameState = {
    format: GAME_STATE_FORMAT,
    id: p.id,
    packId: p.pack.id,
    packVersion: p.pack.version,
    settings: p.settings,
    categories,
    rng: rng.state(),
    phase: 'intro',
    step: 1,
    round: 0,
    schedule,
    ...world,
    players: p.players.map((x) => ({ id: x.id, name: x.name, status: 'alive', hand: hands[x.id]!, actions: dealtActions[x.id]! })),
    ...(actionIds.length ? { actionDeck } : {}),
    exiledThisRound: [],
    log: [],
  }
  const ctx: Ctx = { s: state, env: { pack: p.pack, now: p.now }, events: [], rng }
  emit(ctx, { type: 'gameStarted', players: ids })
  return state
}

/** Катастрофа и бункер партии: случайно по весам и в диапазонах пака. */
function pickWorld(pack: Pack, rounds: number, rng: Rng): Pick<GameState, 'catastrophe' | 'bunker'> {
  const out: Pick<GameState, 'catastrophe' | 'bunker'> = {}
  if (pack.catastrophes?.length) out.catastrophe = pack.catastrophes[weightedIndex(pack.catastrophes.map((c) => c.weight), rng)]!.id
  const b = pack.bunker
  if (b) {
    const inRange = (r: { min: number; max: number }) => r.min + rng.int(r.max - r.min + 1)
    const pool = [...b.cards]
    const cards: { id: string; revealed: boolean }[] = []
    while (cards.length < rounds && pool.length > 0) {
      const [c] = pool.splice(weightedIndex(pool.map((x) => x.weight), rng), 1)
      cards.push({ id: c!.id, revealed: false })
    }
    out.bunker = { area: inRange(b.area), stay: inRange(b.stay), supplies: inRange(b.supplies), cards }
  }
  return out
}

/** Применяет действие. Чистая функция: исходное состояние не меняется. */
export function applyAction(state: GameState, actor: Actor, action: GameAction, env: Env): ApplyResult {
  const s = JSON.parse(JSON.stringify(state)) as GameState
  const ctx: Ctx = { s, env, events: [], rng: createRng(s.rng) }
  try {
    reduce(ctx, actor, action)
    s.rng = ctx.rng.state()
    return { ok: true, state: s, events: ctx.events }
  } catch (e) {
    if (e instanceof GameError) return { ok: false, error: e }
    throw e
  }
}

// ───────────────────────── внутреннее ─────────────────────────

interface Ctx {
  s: GameState
  env: Env
  events: GameEvent[]
  rng: Rng
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never

function emit(ctx: Ctx, ev: DistributiveOmit<GameEvent, 'seq' | 'at'>) {
  const full = { ...ev, seq: ctx.s.log.length + 1, at: ctx.env.now } as GameEvent
  ctx.s.log.push(full)
  ctx.events.push(full)
}

const fail = (code: ConstructorParameters<typeof GameError>[0], params?: Record<string, string | number>): never => {
  throw new GameError(code, params)
}

const aliveIds = (s: GameState) => s.players.filter((p) => p.status === 'alive').map((p) => p.id)
const findPlayer = (s: GameState, id: string): PlayerState => s.players.find((p) => p.id === id) ?? fail('unknownPlayer', { id })

function isController(s: GameState, actor: Actor) {
  return s.settings.leaderMode ? actor.kind === 'leader' : actor.kind === 'host'
}
const canModerate = (s: GameState, actor: Actor) => actor.kind === 'host' || (s.settings.leaderMode && actor.kind === 'leader')

function setPhase(ctx: Ctx, phase: Phase, timerSec = 0) {
  ctx.s.phase = phase
  ctx.s.step++
  if (timerSec > 0) ctx.s.deadline = ctx.env.now + timerSec * 1000
  else delete ctx.s.deadline
}

function reduce(ctx: Ctx, actor: Actor, action: GameAction) {
  const s = ctx.s
  if (s.phase === 'ended') fail('gameOver')
  switch (action.type) {
    case 'next':
      if (actor.kind === 'system') {
        if (action.step !== s.step) fail('stale', { step: s.step })
      } else if (!isController(s, actor)) fail('forbidden')
      return next(ctx)
    case 'reveal':
      return reveal(ctx, actor, action.slot, action.player)
    case 'endTurn':
      return endTurnByPlayer(ctx, actor)
    case 'vote':
      return vote(ctx, actor, action.target)
    case 'leaderPick':
      return leaderPick(ctx, actor, action.players)
    case 'kick':
      if (!canModerate(s, actor)) fail('forbidden')
      return kick(ctx, action.player)
    case 'editCard':
      return editCard(ctx, actor, action.player, action.slot, action.card)
    case 'setRevealed':
      return setRevealed(ctx, actor, action.player, action.slot, action.revealed)
    case 'useAction':
      return useAction(ctx, actor, action.index, action.target)
    case 'eventVote':
      return eventVote(ctx, actor, action.target)
    case 'volunteer':
      return volunteer(ctx, actor)
    case 'eventPick':
      return eventPick(ctx, actor, action.player)
    case 'setIntro':
      return setIntro(ctx, actor, action.text)
  }
}

function next(ctx: Ctx) {
  switch (ctx.s.phase) {
    case 'intro':
      return startRound(ctx, 1)
    case 'event':
      return eventNext(ctx)
    case 'turns':
    case 'justification':
      return endTurn(ctx, ctx.s.phase === 'turns' && !turnComplete(ctx))
    case 'discussion':
      return startVoting(ctx)
    case 'voting':
    case 'revote':
      return closeVoting(ctx)
    case 'roundResult':
      return finishRound(ctx)
    case 'final':
      return endGame(ctx)
    default:
      return fail('wrongPhase', { phase: ctx.s.phase })
  }
}

// ── раунд и ходы ──

function startRound(ctx: Ctx, round: number) {
  const s = ctx.s
  s.round = round
  s.exiledThisRound = []
  const alive = aliveIds(s)
  let starter: string
  if (round === 1 || !s.starter) starter = alive[ctx.rng.int(alive.length)]!
  else {
    const idx = s.players.findIndex((p) => p.id === s.starter)
    const rotated = [...s.players.slice(idx + 1), ...s.players.slice(0, idx + 1)]
    starter = rotated.find((p) => p.status === 'alive')!.id
  }
  s.starter = starter
  const seating = s.players.filter((p) => p.status === 'alive').map((p) => p.id)
  const at = seating.indexOf(starter)
  emit(ctx, { type: 'roundStarted', round, exiles: s.schedule.exiles[round - 1] ?? 0 })
  const nextBunker = s.bunker?.cards.find((c) => !c.revealed)
  if (nextBunker) {
    nextBunker.revealed = true
    emit(ctx, { type: 'bunkerCardRevealed', card: nextBunker.id, round })
  }
  const order = [...seating.slice(at), ...seating.slice(0, at)]
  if (maybeStartEvent(ctx, order)) return
  startTurns(ctx, order)
}

function startTurns(ctx: Ctx, order: string[]) {
  const s = ctx.s
  const alive = new Set(aliveIds(s))
  s.turn = { order: order.filter((id) => alive.has(id)), index: 0, purpose: 'reveal', must: [], free: 0 }
  if (s.turn.order.length === 0) return afterTurns(ctx)
  beginTurn(ctx)
}

// ── вступление ──

export const INTRO_MAX_LENGTH = 2000

/** Подводку пишет ведущий; в партии без ведущего — хост. Только во вступлении. */
function setIntro(ctx: Ctx, actor: Actor, text: string) {
  const s = ctx.s
  if (s.phase !== 'intro') fail('wrongPhase', { phase: s.phase })
  if (s.settings.leaderMode ? actor.kind !== 'leader' : actor.kind !== 'host') fail('forbidden')
  const clean = text.trim().slice(0, INTRO_MAX_LENGTH)
  if (clean) s.introText = clean
  else delete s.introText
  emit(ctx, { type: 'introSet' })
}

// ── события ──

function eventCard(ctx: Ctx) {
  const id = ctx.s.event?.id
  return ctx.env.pack.events?.find((e) => e.id === id)
}

function eventMode(ctx: Ctx) {
  const mode = eventCard(ctx)?.participant ?? 'random'
  return mode === 'leader' && !ctx.s.settings.leaderMode ? 'random' : mode
}

function maybeStartEvent(ctx: Ctx, order: string[]): boolean {
  const s = ctx.s
  if (!s.settings.events) return false
  const candidates = (ctx.env.pack.events ?? []).filter((e) => e.rounds.includes(s.round))
  if (candidates.length === 0) return false
  const ev = candidates[weightedIndex(candidates.map((e) => e.weight), ctx.rng)]!
  s.event = { id: ev.id, votes: {}, pendingOrder: order }
  setPhase(ctx, 'event', s.settings.timers.voting)
  emit(ctx, { type: 'eventStarted', event: ev.id })
  if (eventMode(ctx) === 'random') resolveEvent(ctx, randomAlive(ctx))
  return true
}

const randomAlive = (ctx: Ctx) => {
  const alive = aliveIds(ctx.s)
  return alive[ctx.rng.int(alive.length)]!
}

function resolveEvent(ctx: Ctx, participant: string) {
  const s = ctx.s
  const ev = eventCard(ctx)
  if (!s.event || !ev) return
  const p = findPlayer(s, participant)
  const success = evaluateCondition(ev.check, {
    playerCards: p.hand.map((c) => held(ctx, c.category, c.card)),
    bunkerTags: new Set((s.bunker?.cards ?? []).filter((c) => c.revealed).flatMap((c) => ctx.env.pack.bunker?.cards.find((b) => b.id === c.id)?.tags ?? [])),
    playerCount: s.players.length,
    aliveCount: aliveIds(s).length,
    random: () => ctx.rng.next(),
  })
  s.event.participant = participant
  s.event.success = success
  emit(ctx, { type: 'eventResolved', event: ev.id, participant, success })
  for (const e of success ? ev.onSuccess : ev.onFail) {
    if (s.phase !== 'event') break
    applyEffect(ctx, e, participant, [participant])
  }
}

function eventNext(ctx: Ctx) {
  const s = ctx.s
  const ev = s.event!
  if (ev.participant === undefined) {
    const mode = eventMode(ctx)
    if (mode === 'vote' && Object.keys(ev.votes).length > 0) return resolveEvent(ctx, voteWinner(ctx, ev.votes))
    return resolveEvent(ctx, randomAlive(ctx))
  }
  const order = ev.pendingOrder
  delete s.event
  startTurns(ctx, order)
}

function voteWinner(ctx: Ctx, votes: Record<string, string>): string {
  const counts = new Map<string, number>()
  for (const t of Object.values(votes)) counts.set(t, (counts.get(t) ?? 0) + 1)
  const max = Math.max(...counts.values())
  const top = [...counts].filter(([, n]) => n === max).map(([id]) => id)
  return top[ctx.rng.int(top.length)]!
}

function requireOpenEvent(ctx: Ctx, mode: string) {
  const s = ctx.s
  if (s.phase !== 'event' || !s.event) fail('wrongPhase', { phase: s.phase })
  if (s.event!.participant !== undefined) fail('wrongPhase', { phase: 'eventResolved' })
  if (eventMode(ctx) !== mode) fail('forbidden')
}

function eventVote(ctx: Ctx, actor: Actor, target: string) {
  requireOpenEvent(ctx, 'vote')
  if (actor.kind !== 'player') return fail('forbidden')
  const s = ctx.s
  if (findPlayer(s, actor.id).status !== 'alive') fail('notAlive')
  if (target === actor.id) fail('selfVote')
  if (!aliveIds(s).includes(target)) fail('badTarget', { target })
  s.event!.votes[actor.id] = target
  if (aliveIds(s).every((id) => id in s.event!.votes)) resolveEvent(ctx, voteWinner(ctx, s.event!.votes))
}

function volunteer(ctx: Ctx, actor: Actor) {
  requireOpenEvent(ctx, 'volunteer')
  if (actor.kind !== 'player') return fail('forbidden')
  if (findPlayer(ctx.s, actor.id).status !== 'alive') fail('notAlive')
  resolveEvent(ctx, actor.id)
}

function eventPick(ctx: Ctx, actor: Actor, player: string) {
  requireOpenEvent(ctx, 'leader')
  if (actor.kind !== 'leader') return fail('forbidden')
  if (!aliveIds(ctx.s).includes(player)) fail('badTarget', { target: player })
  resolveEvent(ctx, player)
}

function beginTurn(ctx: Ctx) {
  const s = ctx.s
  const t = s.turn!
  const id = t.order[t.index]!
  if (t.purpose === 'reveal') {
    const hand = findPlayer(s, id).hand
    const firstRound =
      s.round === 1
        ? ctx.env.pack.categories.filter((c) => c.firstRound && s.categories.includes(c.id)).map((c) => c.id)
        : []
    t.must = firstRound.filter((cat) => hand.some((c) => c.category === cat && !c.revealed))
    const unrevealed = hand.filter((c) => !c.revealed).length
    t.free = unrevealed - t.must.length >= 1 ? 1 : 0
    setPhase(ctx, 'turns', s.settings.timers.speech)
  } else {
    t.must = []
    t.free = 0
    setPhase(ctx, 'justification', s.settings.timers.justification)
  }
  emit(ctx, { type: 'turnStarted', player: id, purpose: t.purpose })
}

const currentSpeaker = (s: GameState) => (s.turn ? s.turn.order[s.turn.index] : undefined)

function turnComplete(ctx: Ctx) {
  const t = ctx.s.turn!
  if (t.must.length > 0) return false
  if (t.free === 0) return true
  return findPlayer(ctx.s, currentSpeaker(ctx.s)!).hand.every((c) => c.revealed)
}

function endTurn(ctx: Ctx, skipped: boolean) {
  const s = ctx.s
  const t = s.turn!
  emit(ctx, { type: 'turnEnded', player: t.order[t.index]!, skipped })
  t.index++
  if (t.index < t.order.length) return beginTurn(ctx)
  afterTurns(ctx)
}

function afterTurns(ctx: Ctx) {
  const s = ctx.s
  const purpose = s.turn!.purpose
  delete s.turn
  if (purpose === 'reveal') {
    setPhase(ctx, 'discussion', s.settings.timers.discussion)
    emit(ctx, { type: 'discussionStarted' })
  } else startRevote(ctx)
}

function reveal(ctx: Ctx, actor: Actor, slot: number, forPlayer?: string) {
  const s = ctx.s
  if (s.phase !== 'turns') fail('wrongPhase', { phase: s.phase })
  const speaker = currentSpeaker(s)!
  let target: string
  if (actor.kind === 'player') {
    if (forPlayer !== undefined && forPlayer !== actor.id) fail('forbidden')
    if (actor.id !== speaker) fail('notYourTurn')
    target = actor.id
  } else if (actor.kind === 'leader' && s.settings.leaderMode) {
    target = forPlayer ?? speaker
    if (target !== speaker) fail('notYourTurn')
  } else return fail('forbidden')

  const card = findPlayer(s, target).hand[slot] ?? fail('badSlot', { slot })
  if (card.revealed) fail('alreadyRevealed', { slot })
  const t = s.turn!
  const mustIdx = t.must.indexOf(card.category)
  if (mustIdx >= 0) t.must.splice(mustIdx, 1)
  else if (t.free > 0) t.free--
  else fail('noRevealsLeft')
  card.revealed = true
  emit(ctx, { type: 'cardRevealed', player: target, slot, category: card.category, card: card.card, by: actor.kind === 'player' ? 'player' : 'leader' })
}

function endTurnByPlayer(ctx: Ctx, actor: Actor) {
  const s = ctx.s
  if (s.phase !== 'turns' && s.phase !== 'justification') fail('wrongPhase', { phase: s.phase })
  if (actor.kind !== 'player') fail('forbidden')
  if (actor.kind === 'player' && actor.id !== currentSpeaker(s)) fail('notYourTurn')
  if (s.phase === 'turns' && !turnComplete(ctx)) fail('revealRequired')
  endTurn(ctx, false)
}

// ── голосование ──

function startVoting(ctx: Ctx) {
  const s = ctx.s
  const slots = (s.schedule.exiles[s.round - 1] ?? 0) - s.exiledThisRound.length
  if (slots <= 0) {
    s.lastResult = { round: s.round, exiled: [], counts: {} }
    return finishVote(ctx)
  }
  const immune = new Set(s.immune ?? [])
  const open = aliveIds(s).filter((id) => !immune.has(id))
  s.vote = { candidates: open.length > 0 ? open : aliveIds(s), votes: {}, slots, revote: false }
  setPhase(ctx, 'voting', s.settings.timers.voting)
  emit(ctx, { type: 'votingStarted', revote: false, candidates: s.vote.candidates, slots })
}

function startRevote(ctx: Ctx) {
  const s = ctx.s
  const v = s.vote!
  v.votes = {}
  v.revote = true
  setPhase(ctx, 'revote', s.settings.timers.voting)
  emit(ctx, { type: 'votingStarted', revote: true, candidates: v.candidates, slots: v.slots })
}

function vote(ctx: Ctx, actor: Actor, target: string | null) {
  const s = ctx.s
  if (s.phase !== 'voting' && s.phase !== 'revote') fail('wrongPhase', { phase: s.phase })
  if (actor.kind !== 'player') return fail('forbidden')
  const voter = findPlayer(s, actor.id)
  if (voter.status !== 'alive') fail('notAlive')
  const v = s.vote!
  if (target === null) {
    delete v.votes[voter.id]
    return
  }
  if (target === voter.id) fail('selfVote')
  if (!v.candidates.includes(target)) fail('badTarget', { target })
  v.votes[voter.id] = target
  if (aliveIds(s).every((id) => id in v.votes)) closeVoting(ctx)
}

function closeVoting(ctx: Ctx) {
  const s = ctx.s
  const v = s.vote!
  const counts: Record<string, number> = Object.fromEntries(v.candidates.map((c) => [c, 0]))
  const doubled = new Set(s.doubleVoters ?? [])
  for (const [voter, target] of Object.entries(v.votes)) if (target in counts) counts[target]! += doubled.has(voter) ? 2 : 1
  const open = s.settings.votingMode === 'open'
  emit(ctx, { type: 'votingClosed', counts, ...(open ? { votes: { ...v.votes } } : {}) })
  const prevTie = v.revote ? s.lastResult?.tie : undefined
  s.lastResult = {
    round: s.round,
    exiled: [],
    counts,
    ...(open ? { votes: { ...v.votes } } : {}),
    ...(prevTie ? { tie: prevTie } : {}),
  }

  const sorted = [...v.candidates].sort((a, b) => counts[b]! - counts[a]!)
  if (v.slots >= sorted.length) {
    exile(ctx, sorted)
    return finishVote(ctx)
  }
  const c = counts[sorted[v.slots - 1]!]!
  const above = sorted.filter((id) => counts[id]! > c)
  const atC = sorted.filter((id) => counts[id]! === c)
  const remaining = v.slots - above.length
  if (atC.length === remaining) {
    exile(ctx, [...above, ...atC])
    return finishVote(ctx)
  }

  // Ничья за оставшиеся места: явные лидеры изгоняются сразу.
  exile(ctx, above)
  const tied = s.players.map((p) => p.id).filter((id) => atC.includes(id)) // порядок рассадки
  if (!v.revote) {
    s.lastResult.tie = tied
    emit(ctx, { type: 'tie', candidates: tied, slots: remaining })
    s.vote = { candidates: tied, votes: {}, slots: remaining, revote: false }
    s.turn = { order: tied, index: 0, purpose: 'justify', must: [], free: 0 }
    return beginTurn(ctx)
  }
  const rule = s.settings.tieRule
  if (rule === 'all') exile(ctx, tied)
  if (rule === 'leader') {
    s.vote = { candidates: tied, votes: {}, slots: remaining, revote: true }
    return setPhase(ctx, 'leaderDecision')
  }
  finishVote(ctx)
}

function leaderPick(ctx: Ctx, actor: Actor, players: string[]) {
  const s = ctx.s
  if (s.phase !== 'leaderDecision') fail('wrongPhase', { phase: s.phase })
  // Решает ведущий; в партии без ведущего — хост.
  if (s.settings.leaderMode ? actor.kind !== 'leader' : actor.kind !== 'host') fail('forbidden')
  const v = s.vote!
  const unique = [...new Set(players)]
  if (unique.length !== v.slots || unique.some((id) => !v.candidates.includes(id))) fail('badPick', { slots: v.slots })
  emit(ctx, { type: 'leaderDecided', players: unique })
  exile(ctx, unique)
  finishVote(ctx)
}

function exile(ctx: Ctx, ids: string[]) {
  if (ids.length === 0) return
  const s = ctx.s
  for (const id of ids) {
    const p = findPlayer(s, id)
    p.status = 'exiled'
    p.exiledInRound = s.round
    for (const c of p.hand) c.revealed = true
    s.exiledThisRound.push(id)
  }
  emit(ctx, { type: 'exiled', players: ids, round: s.round })
}

function finishVote(ctx: Ctx) {
  const s = ctx.s
  delete s.vote
  delete s.immune
  delete s.doubleVoters
  delete s.turn
  if (s.lastResult) s.lastResult.exiled = [...s.exiledThisRound]
  reschedule(ctx, s.round + 1)
  setPhase(ctx, 'roundResult')
}

function finishRound(ctx: Ctx) {
  const s = ctx.s
  if (aliveIds(s).length <= s.schedule.seats || s.round >= s.schedule.exiles.length) return finishGame(ctx)
  startRound(ctx, s.round + 1)
}

/** Конец раундов: финал с угрозами (если включён и в паке есть угрозы), иначе итоги. */
function finishGame(ctx: Ctx) {
  const s = ctx.s
  const threats = ctx.env.pack.threats ?? []
  if (!s.settings.threats || threats.length === 0) return endGame(ctx)
  delete s.turn
  delete s.vote
  const group = (ids: string[], withBunker: boolean) => ({
    playerCards: s.players.filter((p) => ids.includes(p.id)).flatMap((p) => p.hand.map((c) => held(ctx, c.category, c.card))),
    bunkerTags: new Set(withBunker ? (s.bunker?.cards ?? []).flatMap((c) => ctx.env.pack.bunker?.cards.find((b) => b.id === c.id)?.tags ?? []) : []),
    playerCount: s.players.length,
    aliveCount: ids.length,
    random: () => ctx.rng.next(),
  })
  // Кто в одиночку справился бы с угрозой: его карты (и бункер). Угрозы, с которыми может
  // справиться хотя бы один участник партии, выбираются в первую очередь — финал проходим.
  const copersOf = (t: (typeof threats)[number]) => s.players.filter((p) => evaluateCondition(t.counter, group([p.id], true))).map((p) => p.id)
  const copers = new Map(threats.map((t) => [t.id, copersOf(t)]))
  const want = Math.min(3, threats.length)
  const picked: typeof threats = []
  for (const pool of [threats.filter((t) => copers.get(t.id)!.length > 0), threats.filter((t) => copers.get(t.id)!.length === 0)]) {
    while (picked.length < want && pool.length > 0) picked.push(pool.splice(weightedIndex(pool.map((t) => t.weight), ctx.rng), 1)[0]!)
  }
  const inside = aliveIds(s)
  const outside = s.players.filter((p) => p.status === 'exiled').map((p) => p.id)
  const results = picked.map((t) => ({
    id: t.id,
    copers: copers.get(t.id)!,
    bunker: inside.length > 0 && evaluateCondition(t.counter, group(inside, true)),
    outside: outside.length > 0 && evaluateCondition(t.counter, group(outside, false)),
  }))
  const survived = (key: 'bunker' | 'outside') => results.filter((r) => r[key]).length * 2 >= results.length
  s.final = { threats: results, bunkerSurvived: inside.length > 0 && survived('bunker'), outsideSurvived: outside.length > 0 && survived('outside') }
  for (const p of s.players) for (const c of p.hand) c.revealed = true
  for (const c of s.bunker?.cards ?? []) c.revealed = true
  setPhase(ctx, 'final')
  emit(ctx, { type: 'finalStarted', bunkerSurvived: s.final.bunkerSurvived, outsideSurvived: s.final.outsideSurvived })
}

function held(ctx: Ctx, category: string, card: string): HeldCard {
  const tags = ctx.env.pack.categories.find((c) => c.id === category)?.cards.find((k) => k.id === card)?.tags ?? []
  return { category, id: card, tags }
}

function endGame(ctx: Ctx) {
  const s = ctx.s
  delete s.turn
  delete s.vote
  s.survivors = aliveIds(s)
  for (const p of s.players) for (const c of p.hand) c.revealed = true
  setPhase(ctx, 'ended')
  emit(ctx, { type: 'gameEnded', survivors: s.survivors })
}

/**
 * Пересчёт расписания с раунда fromRound, чтобы оставшиеся изгнания = живые − места.
 * План ближайших раундов по возможности сохраняется: лишнее снимается с последних раундов,
 * недобор добавляется к ним (по кругу с конца). Если fromRound — текущий раунд, его уже
 * изгнанные учитываются как сыгранная часть плана.
 */
function reschedule(ctx: Ctx, fromRound: number) {
  const s = ctx.s
  const rounds = s.schedule.exiles.length
  const start = Math.max(1, fromRound)
  if (start > rounds) return
  const done = start === s.round ? s.exiledThisRound.length : 0
  const tail = s.schedule.exiles.slice(start - 1)
  tail[0] = Math.max(0, tail[0]! - done)
  let diff = Math.max(0, aliveIds(s).length - s.schedule.seats) - tail.reduce((a, b) => a + b, 0)
  // Тихие (ещё не сыгранные) раунды не трогаем, пока есть раунды с голосованием.
  const quietLeft = Math.max(0, (s.schedule.quiet ?? 0) - (start - 1))
  const first = quietLeft < tail.length ? quietLeft : 0
  for (let i = tail.length - 1; diff !== 0; i = i === first ? tail.length - 1 : i - 1) {
    if (diff > 0) {
      tail[i]!++
      diff--
    } else if (tail.some((x) => x > 0)) {
      if (tail[i]! > 0) {
        tail[i]!--
        diff++
      }
    } else break
  }
  tail[0]! += done
  s.schedule = { ...s.schedule, exiles: [...s.schedule.exiles.slice(0, start - 1), ...tail] }
}

// ── модерация ──

function kick(ctx: Ctx, id: string) {
  const s = ctx.s
  const p = findPlayer(s, id)
  if (p.status !== 'alive') fail('notAlive')
  p.status = 'kicked'
  for (const c of p.hand) c.revealed = true
  emit(ctx, { type: 'kicked', player: id })
  afterRemoval(ctx, id)
}

/** Игрок выбыл посреди раунда (кик или изгнание картой): ход, голосование, расписание. */
function afterRemoval(ctx: Ctx, id: string) {
  const s = ctx.s
  if (aliveIds(s).length <= s.schedule.seats) return finishGame(ctx)

  const inRound = s.phase !== 'intro' && s.phase !== 'roundResult'
  reschedule(ctx, inRound ? s.round : s.round + 1)

  const t = s.turn
  if (t) {
    const pos = t.order.indexOf(id)
    if (pos >= 0) {
      t.order.splice(pos, 1)
      if (pos < t.index) t.index--
      else if (pos === t.index) {
        if (t.index < t.order.length) beginTurn(ctx)
        else afterTurns(ctx)
      }
    }
  }
  const v = s.vote
  if (v) {
    delete v.votes[id]
    for (const [voter, target] of Object.entries(v.votes)) if (target === id) delete v.votes[voter]
    v.candidates = v.candidates.filter((c) => c !== id)
    if (s.phase === 'voting') {
      v.slots = Math.min(v.slots, Math.max(0, (s.schedule.exiles[s.round - 1] ?? 0) - s.exiledThisRound.length))
      if (v.slots === 0) {
        s.lastResult = { round: s.round, exiled: [...s.exiledThisRound], counts: {} }
        return finishVote(ctx)
      }
    }
    if ((s.phase === 'voting' || s.phase === 'revote') && aliveIds(s).every((a) => a in v.votes)) closeVoting(ctx)
  }
}

// ── карты действий ──

const ACTION_PHASES = new Set(['event', 'turns', 'discussion', 'voting', 'revote', 'justification'])

function useAction(ctx: Ctx, actor: Actor, index: number, targetId?: string) {
  const s = ctx.s
  if (actor.kind !== 'player') return fail('forbidden')
  const me = findPlayer(s, actor.id)
  if (me.status !== 'alive') fail('notAlive')
  const slot = me.actions?.[index] ?? fail('badSlot', { slot: index })
  if (slot.used) fail('alreadyUsed')
  const card = ctx.env.pack.actionCards?.find((a) => a.id === slot.id) ?? fail('unknownCard', { card: slot.id })
  const phaseOk = card.phases.includes('any') ? ACTION_PHASES.has(s.phase) : card.phases.includes(s.phase as never)
  if (!phaseOk) fail('wrongPhase', { phase: s.phase })

  const others = aliveIds(s).filter((id) => id !== me.id)
  let targets: string[]
  switch (card.target) {
    case 'chosen':
      if (targetId === undefined) return fail('targetRequired')
      if (targetId === me.id || !others.includes(targetId)) fail('badTarget', { target: targetId })
      targets = [targetId]
      break
    case 'random':
      targets = others.length ? [others[ctx.rng.int(others.length)]!] : []
      break
    case 'self':
      targets = [me.id]
      break
    case 'all':
      targets = aliveIds(s)
      break
    case 'none':
      targets = []
      break
  }
  slot.used = true
  emit(ctx, { type: 'actionUsed', player: me.id, card: card.id, targets })
  for (const e of card.effects) {
    if (s.phase === 'ended' || s.phase === 'final') break
    applyEffect(ctx, e, me.id, targets)
  }
}

/** Неиспользованные карты категории (не на руках и не в сбросе). */
function deckOf(ctx: Ctx, category: string, tag?: string) {
  const s = ctx.s
  const used = new Set([...s.players.flatMap((p) => p.hand.map((c) => `${c.category}/${c.card}`)), ...(s.discarded ?? [])])
  const all = (ctx.env.pack.categories.find((c) => c.id === category)?.cards ?? []).filter((k) => hasRanges(k.text) || !used.has(`${category}/${k.id}`))
  const tagged = tag ? all.filter((k) => k.tags.includes(tag)) : all
  return tagged.length ? tagged : all
}

function drawCard(ctx: Ctx, category: string, tag?: string): string | undefined {
  const deck = deckOf(ctx, category, tag)
  if (deck.length === 0) return undefined
  return deck[weightedIndex(deck.map((k) => k.weight), ctx.rng)]!.id
}

/** Положить в слот другую карту; у карты-шаблона — новые числа. */
function setCard(ctx: Ctx, dealt: DealtCard, cardId: string) {
  dealt.card = cardId
  const k = ctx.env.pack.categories.find((c) => c.id === dealt.category)?.cards.find((x) => x.id === cardId)
  const rolls = k ? rollRanges(k.text, ctx.rng) : undefined
  if (rolls) dealt.rolls = rolls
  else delete dealt.rolls
}

function discard(ctx: Ctx, category: string, card: string) {
  ;(ctx.s.discarded ??= []).push(`${category}/${card}`)
}

function applyEffect(ctx: Ctx, e: Effect, actorId: string, targets: string[]) {
  const s = ctx.s
  const slotOf = (id: string, category: string) => findPlayer(s, id).hand.find((c) => c.category === category)
  switch (e.type) {
    case 'swapCategory':
      for (const t of targets) {
        const a = slotOf(actorId, e.category)
        const b = slotOf(t, e.category)
        if (!a || !b) continue
        ;[a.card, b.card] = [b.card, a.card]
        ;[a.revealed, b.revealed] = [b.revealed, a.revealed]
        ;[a.rolls, b.rolls] = [b.rolls, a.rolls]
        for (const x of [a, b]) if (x.rolls === undefined) delete x.rolls
        emit(ctx, { type: 'cardsSwapped', players: [actorId, t], category: e.category })
      }
      return
    case 'revealCategory':
      for (const t of targets) {
        const hand = findPlayer(s, t).hand
        const slot = hand.findIndex((c) => c.category === e.category && !c.revealed)
        if (slot < 0) continue
        hand[slot]!.revealed = true
        emit(ctx, { type: 'cardRevealed', player: t, slot, category: e.category, card: hand[slot]!.card, by: 'action' })
      }
      return
    case 'rerollCategory':
      for (const t of targets) {
        const c = slotOf(t, e.category)
        const next = c && drawCard(ctx, e.category, e.tag)
        if (!c || !next) continue
        discard(ctx, e.category, c.card)
        setCard(ctx, c, next)
        emit(ctx, { type: 'cardReplaced', player: t, category: e.category })
      }
      return
    case 'stealCard':
      for (const t of targets) {
        const mine = slotOf(actorId, e.category)
        const theirs = slotOf(t, e.category)
        if (!mine || !theirs) continue
        discard(ctx, e.category, mine.card)
        mine.card = theirs.card
        mine.revealed = theirs.revealed
        if (theirs.rolls) mine.rolls = theirs.rolls
        else delete mine.rolls
        const fresh = drawCard(ctx, e.category)
        if (fresh) {
          setCard(ctx, theirs, fresh)
          theirs.revealed = false
        }
        emit(ctx, { type: 'cardsSwapped', players: [actorId, t], category: e.category })
      }
      return
    case 'shuffleCategory': {
      const slots = aliveIds(s).map((id) => slotOf(id, e.category)).filter((x): x is NonNullable<typeof x> => !!x)
      const mixed = shuffle(slots.map((x) => ({ card: x.card, revealed: x.revealed, rolls: x.rolls })), ctx.rng)
      slots.forEach((x, i) => {
        const m = mixed[i]!
        x.card = m.card
        x.revealed = m.revealed
        if (m.rolls) x.rolls = m.rolls
        else delete x.rolls
      })
      emit(ctx, { type: 'categoryShuffled', category: e.category })
      return
    }
    case 'immunity':
      for (const t of targets) {
        ;(s.immune ??= []).push(t)
        if (s.vote && (s.phase === 'voting' || s.phase === 'revote') && s.vote.candidates.length > 1) {
          s.vote.candidates = s.vote.candidates.filter((c) => c !== t)
          for (const [voter, target] of Object.entries(s.vote.votes)) if (target === t) delete s.vote.votes[voter]
        }
        emit(ctx, { type: 'immunityGranted', player: t })
      }
      return
    case 'doubleVote':
      ;(s.doubleVoters ??= []).push(actorId)
      emit(ctx, { type: 'doubleVoteGranted', player: actorId })
      return
    case 'cancelVote':
      if (!s.vote || (s.phase !== 'voting' && s.phase !== 'revote')) return
      s.vote.votes = {}
      setPhase(ctx, s.phase, s.settings.timers.voting)
      emit(ctx, { type: 'voteCancelled' })
      return
    case 'changeSeats': {
      const seats = Math.min(s.players.length - 1, Math.max(1, s.schedule.seats + e.delta))
      if (seats === s.schedule.seats) return
      s.schedule = { ...s.schedule, seats }
      emit(ctx, { type: 'seatsChanged', seats })
      if (aliveIds(s).length <= seats) return finishGame(ctx)
      const inRound = s.phase !== 'intro' && s.phase !== 'roundResult'
      reschedule(ctx, inRound ? s.round : s.round + 1)
      if (s.vote && s.phase === 'voting') s.vote.slots = Math.max(1, Math.min(s.vote.slots, (s.schedule.exiles[s.round - 1] ?? 0) - s.exiledThisRound.length))
      return
    }
    case 'exile':
      for (const t of targets) {
        if (findPlayer(s, t).status !== 'alive') continue
        exile(ctx, [t])
        afterRemoval(ctx, t)
        if (s.phase === 'final' || s.phase === 'ended') return
      }
      return
    case 'giveActionCard': {
      const ids = (ctx.env.pack.actionCards ?? []).map((a) => a.id)
      if (ids.length === 0) return
      for (const t of targets) {
        if (!s.actionDeck?.length) s.actionDeck = shuffle(ids, ctx.rng)
        ;(findPlayer(s, t).actions ??= []).push({ id: s.actionDeck.pop()!, used: false })
        emit(ctx, { type: 'actionCardGiven', player: t })
      }
      return
    }
    case 'revealBunkerCard': {
      const next = s.bunker?.cards.find((c) => !c.revealed)
      if (next) {
        next.revealed = true
        emit(ctx, { type: 'bunkerCardRevealed', card: next.id, round: s.round })
      }
      return
    }
  }
}

function editCard(ctx: Ctx, actor: Actor, playerId: string, slot: number, cardId: string) {
  const s = ctx.s
  if (actor.kind !== 'leader' || !s.settings.leaderMode) fail('forbidden')
  const dealt = findPlayer(s, playerId).hand[slot] ?? fail('badSlot', { slot })
  const cat = ctx.env.pack.categories.find((c) => c.id === dealt.category)
  if (!cat?.cards.some((c) => c.id === cardId)) fail('unknownCard', { category: dealt.category, card: cardId })
  setCard(ctx, dealt, cardId)
  emit(ctx, { type: 'cardEdited', player: playerId, slot, category: dealt.category })
}

function setRevealed(ctx: Ctx, actor: Actor, playerId: string, slot: number, revealed: boolean) {
  const s = ctx.s
  if (actor.kind !== 'leader' || !s.settings.leaderMode) fail('forbidden')
  const dealt = findPlayer(s, playerId).hand[slot] ?? fail('badSlot', { slot })
  if (dealt.revealed === revealed) return
  dealt.revealed = revealed
  if (revealed) emit(ctx, { type: 'cardRevealed', player: playerId, slot, category: dealt.category, card: dealt.card, by: 'leader' })
  else emit(ctx, { type: 'cardHidden', player: playerId, slot, category: dealt.category })
}
