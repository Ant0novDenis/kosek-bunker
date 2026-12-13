import type { TFunction } from 'i18next'
import type { GameView } from '@core/game/view'
import type { GameEvent } from '@core/game/types'
import type { LocalizedText } from '@core/pack/types'

/** Текст на языке интерфейса или первый доступный. */
export function loc(text: LocalizedText | undefined, lang: string): string {
  if (!text) return ''
  return text[lang] ?? text['en'] ?? Object.values(text)[0] ?? ''
}

export const nameOf = (view: GameView, id: string) => view.players.find((p) => p.id === id)?.name ?? id

/** Событие журнала → строка для ленты. Тексты карт берутся из проекции (только видимые). */
export function describeEvent(ev: GameEvent, view: GameView, t: TFunction, lang: string): string {
  const name = (id: string) => nameOf(view, id)
  const names = (ids: readonly string[]) => ids.map(name).join(', ')
  const category = (id: string) => loc(view.categories.find((c) => c.id === id)?.name, lang) || id
  const L = (key: string, params: Record<string, unknown> = {}) => t(`game.log_.${key}`, params)
  switch (ev.type) {
    case 'gameStarted':
      return L('gameStarted')
    case 'roundStarted':
      return L('roundStarted', { round: ev.round })
    case 'bunkerCardRevealed':
      return L('bunkerCardRevealed', { text: loc(view.bunker?.cards.find((c) => c.id === ev.card)?.text, lang) || ev.card })
    case 'turnStarted':
      return L(ev.purpose === 'reveal' ? 'turnReveal' : 'turnJustify', { name: name(ev.player) })
    case 'cardRevealed': {
      const card = view.players.find((p) => p.id === ev.player)?.cards[ev.slot]?.card
      return L('cardRevealed', { name: name(ev.player), category: category(ev.category), text: card ? loc(card.text, lang) : ev.card })
    }
    case 'cardHidden':
      return L('cardHidden', { name: name(ev.player), category: category(ev.category) })
    case 'turnEnded':
      return L(ev.skipped ? 'turnSkipped' : 'turnEnded', { name: name(ev.player) })
    case 'discussionStarted':
      return L('discussionStarted')
    case 'votingStarted':
      return ev.revote ? L('revoteStarted', { names: names(ev.candidates) }) : L('votingStarted')
    case 'votingClosed':
      return L('votingClosed', {
        counts: Object.entries(ev.counts)
          .sort((a, b) => b[1] - a[1])
          .map(([id, n]) => `${name(id)} — ${n}`)
          .join(', '),
      })
    case 'tie':
      return L('tie', { names: names(ev.candidates) })
    case 'leaderDecided':
      return L('leaderDecided', { names: names(ev.players) })
    case 'exiled':
      return L('exiled', { names: names(ev.players) })
    case 'kicked':
      return L('kicked', { name: name(ev.player) })
    case 'cardEdited':
      return L('cardEdited', { name: name(ev.player), category: category(ev.category) })
    case 'gameEnded':
      return L('gameEnded', { names: names(ev.survivors) })
    case 'actionUsed':
      return ev.targets.length && !(ev.targets.length === 1 && ev.targets[0] === ev.player)
        ? L('actionUsedOn', { name: name(ev.player), targets: names(ev.targets) })
        : L('actionUsed', { name: name(ev.player) })
    case 'cardsSwapped':
      return L('cardsSwapped', { a: name(ev.players[0]), b: name(ev.players[1]), category: category(ev.category) })
    case 'cardReplaced':
      return L('cardReplaced', { name: name(ev.player), category: category(ev.category) })
    case 'categoryShuffled':
      return L('categoryShuffled', { category: category(ev.category) })
    case 'immunityGranted':
      return L('immunityGranted', { name: name(ev.player) })
    case 'doubleVoteGranted':
      return L('doubleVoteGranted', { name: name(ev.player) })
    case 'voteCancelled':
      return L('voteCancelled')
    case 'seatsChanged':
      return L('seatsChanged', { seats: ev.seats })
    case 'actionCardGiven':
      return L('actionCardGiven', { name: name(ev.player) })
    case 'finalStarted':
      return L('finalStarted')
    case 'introSet':
      return L('introSet')
    case 'eventStarted':
      return L('eventStarted', { title: loc(view.event?.id === ev.event ? view.event.title : undefined, lang) || ev.event })
    case 'eventResolved':
      return L(ev.success ? 'eventSuccess' : 'eventFail', { name: name(ev.participant) })
  }
}

/** Управляет ли этот участник фазами (ведущий в режиме с ведущим, иначе хост). */
export function isController(view: GameView, you: { role: string; isHost: boolean } | undefined): boolean {
  if (!you) return false
  return view.leaderMode ? you.role === 'leader' : you.isHost
}

/** Сколько секунд осталось до срока (по часам сервера); undefined — без таймера. */
export function secondsLeft(deadline: number | undefined, localNow: number, serverOffset: number): number | undefined {
  if (deadline === undefined) return undefined
  return Math.max(0, Math.ceil((deadline - (localNow + serverOffset)) / 1000))
}
