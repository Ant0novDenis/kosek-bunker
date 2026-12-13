import { z } from 'zod'
import { ID_PATTERN, IMAGE_PATTERN, LANG_PATTERN, PACK_LIMITS as L, TAG_PATTERN, type Condition } from './types'

// Сообщения ошибок — коды PackIssueCode; validate.ts переводит их в PackIssue.
const id = () => z.string().regex(ID_PATTERN, { error: 'schema.invalidId' })
const tag = () => z.string().regex(TAG_PATTERN, { error: 'schema.invalidTag' })

const localized = (max: number) =>
  z
    .record(z.string().regex(LANG_PATTERN, { error: 'schema.invalidLanguage' }), z.string().trim().min(1).max(max))
    .refine((v) => Object.keys(v).length > 0, { error: 'schema.empty' })

const range = {
  min: z.number().int().min(0).max(1000).optional(),
  max: z.number().int().min(0).max(1000).optional(),
}

export const ConditionSchema: z.ZodType<Condition> = z.lazy(() =>
  z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('all'), of: z.array(ConditionSchema).min(1).max(50) }),
    z.strictObject({ type: z.literal('any'), of: z.array(ConditionSchema).min(1).max(50) }),
    z.strictObject({ type: z.literal('not'), of: ConditionSchema }),
    z.strictObject({ type: z.literal('hasTag'), tag: tag(), category: id().optional() }),
    z.strictObject({ type: z.literal('hasCard'), category: id(), card: id() }),
    z.strictObject({ type: z.literal('bunkerHasTag'), tag: tag() }),
    z.strictObject({ type: z.literal('playerCount'), ...range }),
    z.strictObject({ type: z.literal('aliveCount'), ...range }),
    z.strictObject({ type: z.literal('chance'), p: z.number().min(0).max(1) }),
  ]),
)

export const CardSchema = z.strictObject({
  id: id(),
  text: localized(L.maxTextLength),
  tags: z.array(tag()).max(L.maxTagsPerCard).default([]),
  weight: z.number().positive().max(L.maxWeight).default(1),
  requires: ConditionSchema.optional(),
  image: z.string().regex(IMAGE_PATTERN, { error: 'schema.invalidImageName' }).optional(),
})

const RangeSchema = (max: number) =>
  z.strictObject({ min: z.number().int().min(0).max(max), max: z.number().int().min(0).max(max) })

export const CatastropheSchema = z.strictObject({
  id: id(),
  title: localized(L.maxNameLength),
  text: localized(L.maxTextLength * 2),
  intro: localized(L.maxTextLength * 8).optional(),
  tags: z.array(tag()).max(L.maxTagsPerCard).default([]),
  weight: z.number().positive().max(L.maxWeight).default(1),
})

export const BunkerCardSchema = z.strictObject({
  id: id(),
  text: localized(L.maxTextLength),
  tags: z.array(tag()).max(L.maxTagsPerCard).default([]),
  weight: z.number().positive().max(L.maxWeight).default(1),
})

export const BunkerSchema = z.strictObject({
  area: RangeSchema(100_000),
  stay: RangeSchema(1200),
  supplies: RangeSchema(1200),
  cards: z.array(BunkerCardSchema).max(L.maxCardsPerCategory),
})

const catRef = () => id()
export const EffectSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('swapCategory'), category: catRef() }),
  z.strictObject({ type: z.literal('revealCategory'), category: catRef() }),
  z.strictObject({ type: z.literal('rerollCategory'), category: catRef(), tag: tag().optional() }),
  z.strictObject({ type: z.literal('stealCard'), category: catRef() }),
  z.strictObject({ type: z.literal('shuffleCategory'), category: catRef() }),
  z.strictObject({ type: z.literal('immunity') }),
  z.strictObject({ type: z.literal('doubleVote') }),
  z.strictObject({ type: z.literal('cancelVote') }),
  z.strictObject({ type: z.literal('changeSeats'), delta: z.number().int().min(-5).max(5) }),
  z.strictObject({ type: z.literal('exile') }),
  z.strictObject({ type: z.literal('giveActionCard') }),
  z.strictObject({ type: z.literal('revealBunkerCard') }),
])

export const ActionCardSchema = z.strictObject({
  id: id(),
  title: localized(L.maxNameLength),
  text: localized(L.maxTextLength),
  phases: z.array(z.enum(['turns', 'discussion', 'voting', 'revote', 'any'])).min(1).max(5).default(['any']),
  target: z.enum(['self', 'chosen', 'random', 'all', 'none']).default('none'),
  effects: z.array(EffectSchema).min(1).max(10),
  weight: z.number().positive().max(L.maxWeight).default(1),
})

export const ThreatSchema = z.strictObject({
  id: id(),
  title: localized(L.maxNameLength),
  text: localized(L.maxTextLength * 2),
  counter: ConditionSchema,
  weight: z.number().positive().max(L.maxWeight).default(1),
})

export const FinaleSchema = z.strictObject({
  bunkerSurvived: localized(L.maxTextLength * 2),
  bunkerDied: localized(L.maxTextLength * 2),
  outsideSurvived: localized(L.maxTextLength * 2),
  outsideDied: localized(L.maxTextLength * 2),
})

export const EventSchema = z.strictObject({
  id: id(),
  title: localized(L.maxNameLength),
  text: localized(L.maxTextLength * 2),
  rounds: z.array(z.number().int().min(1).max(10)).min(1).max(10),
  participant: z.enum(['vote', 'volunteer', 'random', 'leader']).default('random'),
  check: ConditionSchema,
  onSuccess: z.array(EffectSchema).max(10).default([]),
  onFail: z.array(EffectSchema).max(10).default([]),
  successText: localized(L.maxTextLength).optional(),
  failText: localized(L.maxTextLength).optional(),
  weight: z.number().positive().max(L.maxWeight).default(1),
})

export const CategorySchema = z.strictObject({
  id: id(),
  name: localized(L.maxNameLength),
  firstRound: z.boolean().default(false),
  perPlayer: z.number().int().min(1).max(L.maxPerPlayer).default(1),
  cards: z.array(CardSchema).max(L.maxCardsPerCategory),
})

export const PackSchema = z.strictObject({
  formatVersion: z.literal(1),
  id: id(),
  version: z.string().trim().min(1).max(32),
  languages: z
    .array(z.string().regex(LANG_PATTERN, { error: 'schema.invalidLanguage' }))
    .min(1)
    .max(L.maxLanguages),
  name: localized(L.maxNameLength),
  description: localized(L.maxTextLength * 4).optional(),
  author: z.string().trim().min(1).max(L.maxNameLength).optional(),
  catastrophes: z.array(CatastropheSchema).min(1).max(L.maxCardsPerCategory).optional(),
  bunker: BunkerSchema.optional(),
  actionCards: z.array(ActionCardSchema).max(L.maxCardsPerCategory).optional(),
  threats: z.array(ThreatSchema).max(L.maxCardsPerCategory).optional(),
  finale: FinaleSchema.optional(),
  events: z.array(EventSchema).max(L.maxCardsPerCategory).optional(),
  categories: z.array(CategorySchema).min(1).max(L.maxCategories),
})
