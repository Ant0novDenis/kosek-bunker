import type { Pack } from '../pack/types'
import { dealHands } from './deal'
import { GameError } from './errors'
import { createRng, seedRng, weightedIndex, type Rng } from './rng'
import { computeSchedule, MAX_PLAYERS, MIN_PLAYERS } from './schedule'
import type { GameSettings } from './settings'
import { GAME_STATE_FORMAT, type Actor, type GameAction, type GameEvent, type GameState, type Phase, type PlayerState } from './types'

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
  })
  const world = pickWorld(p.pack, schedule.exiles.length, rng)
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
    players: p.players.map((x) => ({ id: x.id, name: x.name, status: 'alive', hand: hands[x.id]! })),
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
  }
}

function next(ctx: Ctx) {
  switch (ctx.s.phase) {
    case 'intro':
      return startRound(ctx, 1)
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
  s.turn = { order: [...seating.slice(at), ...seating.slice(0, at)], index: 0, purpose: 'reveal', must: [], free: 0 }
  beginTurn(ctx)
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
  s.vote = { candidates: aliveIds(s), votes: {}, slots, revote: false }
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
  for (const target of Object.values(v.votes)) if (target in counts) counts[target]!++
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
  const rule = s.settings.tieRule === 'leader' && !s.settings.leaderMode ? 'all' : s.settings.tieRule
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
  if (actor.kind !== 'leader' || !s.settings.leaderMode) fail('forbidden')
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
  delete s.turn
  if (s.lastResult) s.lastResult.exiled = [...s.exiledThisRound]
  reschedule(ctx, s.round + 1)
  setPhase(ctx, 'roundResult')
}

function finishRound(ctx: Ctx) {
  const s = ctx.s
  if (aliveIds(s).length <= s.schedule.seats || s.round >= s.schedule.exiles.length) return endGame(ctx)
  startRound(ctx, s.round + 1)
}

function endGame(ctx: Ctx) {
  const s = ctx.s
  delete s.turn
  delete s.vote
  s.survivors = aliveIds(s)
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
  for (let i = tail.length - 1; diff !== 0; i = i === 0 ? tail.length - 1 : i - 1) {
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
  s.schedule = { seats: s.schedule.seats, exiles: [...s.schedule.exiles.slice(0, start - 1), ...tail] }
}

// ── модерация ──

function kick(ctx: Ctx, id: string) {
  const s = ctx.s
  const p = findPlayer(s, id)
  if (p.status !== 'alive') fail('notAlive')
  p.status = 'kicked'
  for (const c of p.hand) c.revealed = true
  emit(ctx, { type: 'kicked', player: id })

  if (aliveIds(s).length <= s.schedule.seats) return endGame(ctx)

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
        s.lastResult = { round: s.round, exiled: [], counts: {} }
        return finishVote(ctx)
      }
    }
    if ((s.phase === 'voting' || s.phase === 'revote') && aliveIds(s).every((a) => a in v.votes)) closeVoting(ctx)
  }
}

function editCard(ctx: Ctx, actor: Actor, playerId: string, slot: number, cardId: string) {
  const s = ctx.s
  if (actor.kind !== 'leader' || !s.settings.leaderMode) fail('forbidden')
  const dealt = findPlayer(s, playerId).hand[slot] ?? fail('badSlot', { slot })
  const cat = ctx.env.pack.categories.find((c) => c.id === dealt.category)
  if (!cat?.cards.some((c) => c.id === cardId)) fail('unknownCard', { category: dealt.category, card: cardId })
  dealt.card = cardId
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
