/**
 * Модель пака. Формат 1: метаданные, категории характеристик с картами, условия.
 * Катастрофы, бункер, карты действий, угрозы и события добавятся в следующих этапах
 * как необязательные разделы того же формата.
 */

export const PACK_FORMAT_VERSION = 1

/** Текст на нескольких языках: { ru: '…', en: '…' }. */
export type LocalizedText = Record<string, string>

export interface Pack {
  formatVersion: 1
  id: string
  version: string
  /** Языки пака; первый — основной (используется, если нужного языка нет). */
  languages: string[]
  name: LocalizedText
  description?: LocalizedText
  author?: string
  /** Катастрофа партии выбирается случайно (по весам). */
  catastrophes?: Catastrophe[]
  bunker?: BunkerSpec
  actionCards?: ActionCard[]
  /** Угрозы финала: группа справляется, если выполнено условие counter. */
  threats?: Threat[]
  finale?: Finale
  /** События и испытания в начале раундов. */
  events?: EventCard[]
  categories: Category[]
}

export type EventParticipant = 'vote' | 'volunteer' | 'random' | 'leader'

export interface EventCard {
  id: string
  title: LocalizedText
  text: LocalizedText
  /** В начале каких раундов может случиться. */
  rounds: number[]
  participant: EventParticipant
  /** Успех, если условие выполнено по картам участника. */
  check: Condition
  onSuccess: Effect[]
  onFail: Effect[]
  successText?: LocalizedText
  failText?: LocalizedText
  weight: number
}

/** Эффекты, которые в событии бессмысленны (нужна вторая сторона или идёт не голосование). */
export const EVENT_FORBIDDEN_EFFECTS: readonly EffectType[] = ['swapCategory', 'stealCard', 'cancelVote']

export type ActionPhase = 'turns' | 'discussion' | 'voting' | 'revote' | 'any'
export type ActionTarget = 'self' | 'chosen' | 'random' | 'all' | 'none'

export type Effect =
  | { type: 'swapCategory'; category: string }
  | { type: 'revealCategory'; category: string }
  | { type: 'rerollCategory'; category: string; tag?: string }
  | { type: 'stealCard'; category: string }
  | { type: 'shuffleCategory'; category: string }
  | { type: 'immunity' }
  | { type: 'doubleVote' }
  | { type: 'cancelVote' }
  | { type: 'changeSeats'; delta: number }
  | { type: 'exile' }
  | { type: 'giveActionCard' }
  | { type: 'revealBunkerCard' }

export type EffectType = Effect['type']
export const EFFECT_TYPES: readonly EffectType[] = [
  'swapCategory',
  'revealCategory',
  'rerollCategory',
  'stealCard',
  'shuffleCategory',
  'immunity',
  'doubleVote',
  'cancelVote',
  'changeSeats',
  'exile',
  'giveActionCard',
  'revealBunkerCard',
]
/** Эффекты, которым нужна цель (не «нет цели»). */
export const TARGETED_EFFECTS: readonly EffectType[] = ['swapCategory', 'revealCategory', 'rerollCategory', 'stealCard', 'immunity', 'exile', 'giveActionCard']

export interface ActionCard {
  id: string
  title: LocalizedText
  text: LocalizedText
  /** Когда можно применить. */
  phases: ActionPhase[]
  target: ActionTarget
  effects: Effect[]
  weight: number
}

export interface Threat {
  id: string
  title: LocalizedText
  text: LocalizedText
  counter: Condition
  weight: number
}

export interface Finale {
  bunkerSurvived: LocalizedText
  bunkerDied: LocalizedText
  outsideSurvived: LocalizedText
  outsideDied: LocalizedText
}

export interface Catastrophe {
  id: string
  title: LocalizedText
  text: LocalizedText
  /** Подводка ведущего: показывается всем в окне вступления перед игрой. */
  intro?: LocalizedText
  tags: string[]
  weight: number
}

export interface Range {
  min: number
  max: number
}

export interface BunkerSpec {
  /** Площадь, м². */
  area: Range
  /** Сколько сидеть в бункере, месяцев. */
  stay: Range
  /** На сколько месяцев запасов. */
  supplies: Range
  /** Карты бункера: по одной открывается в начале каждого раунда. */
  cards: BunkerCard[]
}

export interface BunkerCard {
  id: string
  text: LocalizedText
  tags: string[]
  weight: number
}

export interface Category {
  id: string
  name: LocalizedText
  /** Обязательна к открытию в первом раунде (в стандартном паке — профессия). */
  firstRound: boolean
  /** Сколько карт этой категории получает каждый игрок. */
  perPlayer: number
  cards: Card[]
}

export interface Card {
  id: string
  text: LocalizedText
  tags: string[]
  /** Относительная вероятность выпадения при раздаче. */
  weight: number
  /** Карта может достаться игроку, только если условие выполнено. */
  requires?: Condition
  /** Имя файла картинки в папке images/ архива .bunkerpack. */
  image?: string
}

export type Condition =
  | { type: 'all'; of: Condition[] }
  | { type: 'any'; of: Condition[] }
  | { type: 'not'; of: Condition }
  | { type: 'hasTag'; tag: string; category?: string }
  | { type: 'hasCard'; category: string; card: string }
  | { type: 'bunkerHasTag'; tag: string }
  | { type: 'playerCount'; min?: number; max?: number }
  | { type: 'aliveCount'; min?: number; max?: number }
  | { type: 'chance'; p: number }

export type ConditionType = Condition['type']
export const CONDITION_TYPES: readonly ConditionType[] = [
  'all',
  'any',
  'not',
  'hasTag',
  'hasCard',
  'bunkerHasTag',
  'playerCount',
  'aliveCount',
  'chance',
]

/** Ограничения против битых и злонамеренных файлов. */
export const PACK_LIMITS = {
  maxFileBytes: 20 * 1024 * 1024,
  maxImageBytes: 2 * 1024 * 1024,
  maxConditionDepth: 16,
  maxTextLength: 1000,
  maxNameLength: 120,
  maxCategories: 50,
  maxCardsPerCategory: 1000,
  maxTagsPerCard: 20,
  maxLanguages: 10,
  maxPerPlayer: 5,
  maxWeight: 100,
  maxPlayers: 16,
} as const

export const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
export const TAG_PATTERN = /^[\p{L}\p{N}_-]{1,32}$/u
export const LANG_PATTERN = /^[a-z]{2,3}$/
export const IMAGE_PATTERN = /^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,99}\.(png|jpe?g|webp)$/i
