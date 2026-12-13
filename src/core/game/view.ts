import { renderLocalized } from '../pack/textTemplate'
import type { ActionPhase, ActionTarget, EventParticipant, LocalizedText, Pack } from '../pack/types'
import type { GameEvent, GameState, Phase, RoundResult, TurnState } from './types'

/** Кто смотрит. Изгнанный игрок видит как зритель (его карты и так открыты). */
export type Viewer = { kind: 'player'; id: string } | { kind: 'leader' } | { kind: 'spectator' } | { kind: 'screen' }

export interface ViewCard {
  slot: number
  category: string
  revealed: boolean
  /** Есть, только если зрителю можно видеть карту. */
  card?: { id: string; text: LocalizedText }
}

export interface ViewPlayer {
  id: string
  name: string
  status: 'alive' | 'exiled' | 'kicked'
  exiledInRound?: number
  cards: ViewCard[]
  hasVoted?: boolean
  /** Сколько неиспользованных карт действий (у чужих — только число). */
  actionsLeft?: number
}

export interface ViewAction {
  index: number
  id: string
  title: LocalizedText
  text: LocalizedText
  used: boolean
  target: ActionTarget
  phases: ActionPhase[]
}

export interface GameView {
  id: string
  phase: Phase
  step: number
  round: number
  totalRounds: number
  seats: number
  exilesThisRound: number
  deadline?: number
  viewer: Viewer
  leaderMode: boolean
  votingMode: 'open' | 'anonymous'
  categories: { id: string; name: LocalizedText }[]
  players: ViewPlayer[]
  turn?: Pick<TurnState, 'purpose' | 'must' | 'free'> & { speaker: string; queue: string[] }
  vote?: { candidates: string[]; slots: number; revote: boolean; votedCount: number; eligibleCount: number; myVote?: string | null }
  lastResult?: RoundResult
  survivors?: string[]
  catastrophe?: { id: string; title: LocalizedText; text: LocalizedText }
  bunker?: { area: number; stay: number; supplies: number; total: number; cards: { id: string; text: LocalizedText }[] }
  /** Только ведущему: карты пака по категориям — для правки карт игроков. */
  leaderOptions?: Record<string, { id: string; text: LocalizedText }[]>
  /** Свои карты действий (только игроку). */
  myActions?: ViewAction[]
  /** Подводка ведущего во вступлении. */
  introText?: string
  event?: {
    id: string
    title: LocalizedText
    text: LocalizedText
    mode: EventParticipant
    participant?: string
    success?: boolean
    resultText?: LocalizedText
    votedCount: number
    myVote?: string
  }
  final?: {
    threats: { id: string; title: LocalizedText; text: LocalizedText; bunker: boolean; outside: boolean; copers: string[] }[]
    bunkerSurvived: boolean
    outsideSurvived: boolean
    story: { bunker: LocalizedText; outside: LocalizedText }
  }
  log: GameEvent[]
}

/** Проекция состояния для конкретного зрителя: скрытые карты других не попадают в результат. */
export function viewFor(state: GameState, viewer: Viewer, pack: Pack): GameView {
  const isLeader = viewer.kind === 'leader' && state.settings.leaderMode
  const ownId = viewer.kind === 'player' ? viewer.id : undefined
  const allOpen = state.phase === 'ended' || state.phase === 'final'
  const text = (category: string, card: string, rolls?: number[]): LocalizedText =>
    renderLocalized(pack.categories.find((c) => c.id === category)?.cards.find((k) => k.id === card)?.text ?? { en: card }, rolls)

  const votes = state.vote?.votes ?? {}
  const voting = state.phase === 'voting' || state.phase === 'revote'
  const players: ViewPlayer[] = state.players.map((p) => {
    const canSee = allOpen || isLeader || p.id === ownId
    const vp: ViewPlayer = {
      id: p.id,
      name: p.name,
      status: p.status,
      cards: p.hand.map((c, slot) => ({
        slot,
        category: c.category,
        revealed: c.revealed,
        ...(c.revealed || canSee ? { card: { id: c.card, text: text(c.category, c.card, c.rolls) } } : {}),
      })),
    }
    if (p.exiledInRound !== undefined) vp.exiledInRound = p.exiledInRound
    if (voting) vp.hasVoted = p.id in votes
    if (p.actions?.length) vp.actionsLeft = p.actions.filter((a) => !a.used).length
    return vp
  })

  const view: GameView = {
    id: state.id,
    phase: state.phase,
    step: state.step,
    round: state.round,
    totalRounds: state.schedule.exiles.length,
    seats: state.schedule.seats,
    exilesThisRound: state.schedule.exiles[state.round - 1] ?? 0,
    viewer,
    leaderMode: state.settings.leaderMode,
    votingMode: state.settings.votingMode,
    categories: state.categories.map((id) => ({ id, name: pack.categories.find((c) => c.id === id)?.name ?? { en: id } })),
    players,
    log: state.log,
  }
  if (state.deadline !== undefined) view.deadline = state.deadline
  if (state.turn) {
    view.turn = {
      speaker: state.turn.order[state.turn.index]!,
      queue: [...state.turn.order],
      purpose: state.turn.purpose,
      must: [...state.turn.must],
      free: state.turn.free,
    }
  }
  if (state.vote && (voting || state.phase === 'leaderDecision' || state.phase === 'justification')) {
    const eligible = state.players.filter((p) => p.status === 'alive')
    view.vote = {
      candidates: [...state.vote.candidates],
      slots: state.vote.slots,
      revote: state.vote.revote,
      votedCount: voting ? eligible.filter((p) => p.id in votes).length : 0,
      eligibleCount: eligible.length,
    }
    if (ownId !== undefined && voting) view.vote.myVote = votes[ownId] ?? null
  }
  if (state.catastrophe) {
    const c = pack.catastrophes?.find((x) => x.id === state.catastrophe)
    view.catastrophe = { id: state.catastrophe, title: c?.title ?? { en: state.catastrophe }, text: c?.text ?? {} }
  }
  if (state.bunker) {
    const showAll = isLeader || allOpen
    view.bunker = {
      area: state.bunker.area,
      stay: state.bunker.stay,
      supplies: state.bunker.supplies,
      total: state.bunker.cards.length,
      cards: state.bunker.cards
        .filter((c) => c.revealed || showAll)
        .map((c) => ({ id: c.id, text: pack.bunker?.cards.find((x) => x.id === c.id)?.text ?? { en: c.id } })),
    }
  }
  if (isLeader) {
    view.leaderOptions = Object.fromEntries(
      state.categories.map((id) => [id, (pack.categories.find((c) => c.id === id)?.cards ?? []).map((k) => ({ id: k.id, text: renderLocalized(k.text) }))]),
    )
  }
  const me = ownId !== undefined ? state.players.find((p) => p.id === ownId) : undefined
  if (me?.actions?.length) {
    view.myActions = me.actions.map((a, index) => {
      const c = pack.actionCards?.find((x) => x.id === a.id)
      return { index, id: a.id, title: c?.title ?? { en: a.id }, text: c?.text ?? {}, used: a.used, target: c?.target ?? 'none', phases: c?.phases ?? ['any'] }
    })
  }
  if (state.final) {
    const f = state.final
    const fin = pack.finale
    view.final = {
      threats: f.threats.map((t) => {
        const th = pack.threats?.find((x) => x.id === t.id)
        return { ...t, title: th?.title ?? { en: t.id }, text: th?.text ?? {} }
      }),
      bunkerSurvived: f.bunkerSurvived,
      outsideSurvived: f.outsideSurvived,
      story: {
        bunker: (f.bunkerSurvived ? fin?.bunkerSurvived : fin?.bunkerDied) ?? {},
        outside: (f.outsideSurvived ? fin?.outsideSurvived : fin?.outsideDied) ?? {},
      },
    }
  }
  if (state.introText) view.introText = state.introText
  if (state.event) {
    const card = pack.events?.find((e) => e.id === state.event!.id)
    const mode = card?.participant === 'leader' && !state.settings.leaderMode ? 'random' : (card?.participant ?? 'random')
    view.event = {
      id: state.event.id,
      title: card?.title ?? { en: state.event.id },
      text: card?.text ?? {},
      mode,
      votedCount: Object.keys(state.event.votes).length,
    }
    if (state.event.participant !== undefined) view.event.participant = state.event.participant
    if (state.event.success !== undefined) {
      view.event.success = state.event.success
      const rt = state.event.success ? card?.successText : card?.failText
      if (rt) view.event.resultText = rt
    }
    if (ownId !== undefined && state.event.votes[ownId]) view.event.myVote = state.event.votes[ownId]
  }
  if (state.lastResult) view.lastResult = state.lastResult
  if (state.survivors) view.survivors = [...state.survivors]
  return view
}
