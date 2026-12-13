import { hasRanges, parseRanges, type RangeSlot } from './textTemplate'
import type { z } from 'zod'
import { formatPath, PACK_ISSUE_CODES, type PackIssue, type PackIssueCode } from './issues'
import { PackSchema } from './schema'
import { EVENT_FORBIDDEN_EFFECTS, PACK_FORMAT_VERSION, PACK_LIMITS, TARGETED_EFFECTS, type Condition, type LocalizedText, type Pack } from './types'

/** Позиции элементов исходного файла (XML): ключ — formatPath(path). */
export type SourceMap = ReadonlyMap<string, { line: number; column: number }>

export interface PackValidationResult {
  /** Есть, если нет ошибок (предупреждения допустимы). Значения по умолчанию подставлены. */
  pack?: Pack
  issues: PackIssue[]
}

export interface ValidateOptions {
  sourceMap?: SourceMap
  /** Имена картинок, которые есть в архиве. Если не задано — ссылки на картинки не проверяются. */
  images?: ReadonlySet<string>
}

type Path = (string | number)[]
const MAX_RAW_DEPTH = 64
/** По карте бункера на раунд при авто-расписании (до 5 раундов). */
const BUNKER_CARDS_NEEDED = 5

/**
 * Полная проверка пака: схема (типы, форматы, ограничения), ссылки и повторы id,
 * переводы, играбельность. Никогда не бросает — всё возвращается в `issues`.
 */
export function validatePack(raw: unknown, opts: ValidateOptions = {}): PackValidationResult {
  const issues: PackIssue[] = []
  const add = (severity: PackIssue['severity'], code: PackIssueCode, path: Path, params?: PackIssue['params']) => {
    const issue: PackIssue = { severity, code, path, ...(params ? { params } : {}) }
    const where = whereOf(raw, path)
    if (where) issue.where = where
    const loc = locate(opts.sourceMap, path)
    if (loc) Object.assign(issue, loc)
    issues.push(issue)
  }

  try {
    if (isObject(raw) && typeof raw['formatVersion'] === 'number' && raw['formatVersion'] !== PACK_FORMAT_VERSION) {
      add('error', 'schema.unsupportedFormat', ['formatVersion'], {
        version: raw['formatVersion'],
        supported: PACK_FORMAT_VERSION,
      })
      return { issues }
    }
    if (depthExceeds(raw, MAX_RAW_DEPTH)) {
      add('error', 'pack.conditionTooDeep', [], { max: PACK_LIMITS.maxConditionDepth })
      return { issues }
    }

    const parsed = PackSchema.safeParse(raw)
    if (!parsed.success) {
      for (const zi of parsed.error.issues) mapZodIssue(zi, raw, add)
      return { issues }
    }
    const pack = parsed.data as Pack
    checkSemantics(pack, opts, add)
    return issues.some((i) => i.severity === 'error') ? { issues } : { pack, issues }
  } catch (e) {
    add('error', 'schema.invalid', [], { message: e instanceof Error ? e.message : String(e) })
    return { issues }
  }
}

type Add = (severity: PackIssue['severity'], code: PackIssueCode, path: Path, params?: PackIssue['params']) => void

// ───────────────────────── схема ─────────────────────────

const OUR_CODES = new Set<string>(PACK_ISSUE_CODES)

function mapZodIssue(zi: z.core.$ZodIssue, raw: unknown, add: Add) {
  const path = zi.path.map((p) => (typeof p === 'symbol' ? String(p) : p)) as Path
  const value = getAt(raw, path)
  const own = OUR_CODES.has(zi.message) ? (zi.message as PackIssueCode) : undefined

  switch (zi.code) {
    case 'invalid_type':
      if (value === undefined) return add('error', 'schema.required', path, { field: String(path.at(-1) ?? '') })
      return add('error', 'schema.invalidType', path, {
        expected: String(zi.expected),
        received: describe(value),
        value: describeValue(value),
      })
    case 'too_small': {
      const min = Number(zi.minimum)
      if (zi.origin === 'string') return add('error', min <= 1 ? 'schema.empty' : 'schema.tooShort', path, { min })
      if (zi.origin === 'array' || zi.origin === 'set')
        return add('error', 'schema.tooFewItems', path, { min })
      return add('error', 'schema.tooSmall', path, { min, ...(zi.inclusive === false ? { exclusive: 1 } : {}) })
    }
    case 'too_big': {
      const max = Number(zi.maximum)
      if (zi.origin === 'string') return add('error', 'schema.tooLong', path, { max })
      if (zi.origin === 'array' || zi.origin === 'set') return add('error', 'schema.tooManyItems', path, { max })
      return add('error', 'schema.tooBig', path, { max })
    }
    case 'invalid_format':
      return add('error', own ?? 'schema.invalidValue', path, { value: describeValue(value) })
    case 'invalid_value':
      return add('error', 'schema.invalidValue', path, {
        value: describeValue(value),
        allowed: zi.values.map((v) => String(v)).join(', '),
      })
    case 'unrecognized_keys':
      for (const key of zi.keys) add('error', 'schema.unknownKey', [...path, key], { key })
      return
    case 'invalid_union':
      // Zod 4: путь уже указывает на поле-дискриминатор (…, 'type').
      if ((zi as { note?: string }).note === 'No matching discriminator') {
        if (value === undefined) return add('error', 'schema.required', path, { field: 'type' })
        const code = path.includes('effects') ? 'schema.unknownEffectType' : 'schema.unknownConditionType'
        return add('error', code, path, { value: describeValue(value) })
      }
      return add('error', 'schema.invalidType', path, { expected: 'object', received: describe(value) })
    case 'invalid_key': {
      const inner = zi.issues[0]?.message
      const code = inner && OUR_CODES.has(inner) ? (inner as PackIssueCode) : 'schema.invalidValue'
      return add('error', code, path, { value: describeValue(path.at(-1)) })
    }
    case 'custom':
      return add('error', own ?? 'schema.invalid', path, own ? undefined : { message: zi.message })
    default:
      return add('error', own ?? 'schema.invalid', path, { message: zi.message })
  }
}

// ───────────────────────── смысл ─────────────────────────

function checkSemantics(pack: Pack, opts: ValidateOptions, add: Add) {
  const langs = pack.languages
  const seenLang = new Set<string>()
  langs.forEach((l, i) => {
    if (seenLang.has(l)) add('error', 'pack.duplicateLanguage', ['languages', i], { lang: l })
    seenLang.add(l)
  })

  const checkText = (text: LocalizedText | undefined, path: Path) => {
    if (!text) return
    for (const l of seenLang) if (!(l in text)) add('warning', 'pack.missingTranslation', path, { lang: l })
    for (const l of Object.keys(text)) if (!seenLang.has(l)) add('warning', 'pack.undeclaredLanguage', [...path, l], { lang: l })
  }
  /** Диапазоны {min-max} одинаковы во всех языках карты, min ≤ max. */
  const checkRanges = (text: LocalizedText, path: Path) => {
    const sig = Object.values(text).map((t) => parseRanges(t))
    for (const r of sig[0] ?? []) if (r.min > r.max) add('error', 'pack.badRange', path, { min: r.min, max: r.max })
    const key = (rs: RangeSlot[]) => rs.map((r) => `${r.min}-${r.max}`).join(',')
    if (sig.some((rs) => key(rs) !== key(sig[0]!))) add('error', 'pack.rangeMismatch', path, {})
  }
  checkText(pack.name, ['name'])
  checkText(pack.description, ['description'])

  const seenCatastrophe = new Set<string>()
  pack.catastrophes?.forEach((c, i) => {
    if (seenCatastrophe.has(c.id)) add('error', 'pack.duplicateId', ['catastrophes', i, 'id'], { id: c.id, kind: 'catastrophe' })
    seenCatastrophe.add(c.id)
    checkText(c.title, ['catastrophes', i, 'title'])
    checkText(c.text, ['catastrophes', i, 'text'])
    checkText(c.intro, ['catastrophes', i, 'intro'])
  })
  if (pack.bunker) {
    const b = pack.bunker
    for (const key of ['area', 'stay', 'supplies'] as const) {
      if (b[key].min > b[key].max) add('error', 'pack.minGreaterThanMax', ['bunker', key], { min: b[key].min, max: b[key].max })
    }
    const seenB = new Set<string>()
    b.cards.forEach((c, i) => {
      if (seenB.has(c.id)) add('error', 'pack.duplicateId', ['bunker', 'cards', i, 'id'], { id: c.id, kind: 'bunkerCard' })
      seenB.add(c.id)
      checkText(c.text, ['bunker', 'cards', i, 'text'])
    })
    if (b.cards.length < BUNKER_CARDS_NEEDED)
      add('warning', 'pack.notEnoughBunkerCards', ['bunker', 'cards'], { have: b.cards.length, need: BUNKER_CARDS_NEEDED })
  }

  const categoryIndex = new Map<string, number>()
  pack.categories.forEach((c, i) => {
    if (!categoryIndex.has(c.id)) categoryIndex.set(c.id, i)
  })
  const categoryIds = new Set(pack.categories.map((c) => c.id))

  const seenAction = new Set<string>()
  pack.actionCards?.forEach((a, i) => {
    const apath: Path = ['actionCards', i]
    if (seenAction.has(a.id)) add('error', 'pack.duplicateId', [...apath, 'id'], { id: a.id, kind: 'actionCard' })
    seenAction.add(a.id)
    checkText(a.title, [...apath, 'title'])
    checkText(a.text, [...apath, 'text'])
    a.effects.forEach((e, k) => {
      const epath: Path = [...apath, 'effects', k]
      if ('category' in e && !categoryIds.has(e.category)) add('error', 'pack.unknownCategory', [...epath, 'category'], { id: e.category })
      if (TARGETED_EFFECTS.includes(e.type) && a.target === 'none') add('error', 'pack.effectNeedsTarget', epath, { effect: e.type })
      if ((e.type === 'swapCategory' || e.type === 'stealCard') && a.target !== 'chosen' && a.target !== 'random')
        if (a.target !== 'none') add('error', 'pack.effectBadTarget', epath, { effect: e.type, target: a.target })
    })
  })
  const seenThreat = new Set<string>()
  pack.threats?.forEach((th, i) => {
    if (seenThreat.has(th.id)) add('error', 'pack.duplicateId', ['threats', i, 'id'], { id: th.id, kind: 'threat' })
    seenThreat.add(th.id)
    checkText(th.title, ['threats', i, 'title'])
    checkText(th.text, ['threats', i, 'text'])
    // Угроза проверяется в конце партии: «позже» здесь не бывает — ownIndex за пределами категорий.
    checkCondition(th.counter, ['threats', i, 'counter'], 1, { pack, categoryIndex, ownIndex: Number.POSITIVE_INFINITY }, add)
  })
  const seenEvent = new Set<string>()
  pack.events?.forEach((ev, i) => {
    const epath: Path = ['events', i]
    if (seenEvent.has(ev.id)) add('error', 'pack.duplicateId', [...epath, 'id'], { id: ev.id, kind: 'event' })
    seenEvent.add(ev.id)
    checkText(ev.title, [...epath, 'title'])
    checkText(ev.text, [...epath, 'text'])
    checkText(ev.successText, [...epath, 'successText'])
    checkText(ev.failText, [...epath, 'failText'])
    checkCondition(ev.check, [...epath, 'check'], 1, { pack, categoryIndex, ownIndex: Number.POSITIVE_INFINITY }, add)
    for (const branch of ['onSuccess', 'onFail'] as const) {
      ev[branch].forEach((e, k) => {
        const fpath: Path = [...epath, branch, k]
        if ('category' in e && !categoryIds.has(e.category)) add('error', 'pack.unknownCategory', [...fpath, 'category'], { id: e.category })
        if (EVENT_FORBIDDEN_EFFECTS.includes(e.type)) add('error', 'pack.effectNotForEvents', fpath, { effect: e.type })
      })
    }
  })
  if (pack.finale) for (const k of ['bunkerSurvived', 'bunkerDied', 'outsideSurvived', 'outsideDied'] as const) checkText(pack.finale[k], ['finale', k])

  const seenCategory = new Set<string>()
  pack.categories.forEach((c, i) => {
    if (seenCategory.has(c.id)) add('error', 'pack.duplicateId', ['categories', i, 'id'], { id: c.id, kind: 'category' })
    seenCategory.add(c.id)
  })

  pack.categories.forEach((cat, ci) => {
    const cpath: Path = ['categories', ci]
    checkText(cat.name, [...cpath, 'name'])
    if (cat.cards.length === 0) add('error', 'pack.emptyCategory', cpath, { id: cat.id })
    else {
      const need = PACK_LIMITS.maxPlayers * cat.perPlayer
      if (cat.cards.length < need && !cat.cards.some((k) => hasRanges(k.text))) add('warning', 'pack.notEnoughCards', cpath, { id: cat.id, have: cat.cards.length, need })
    }
    const seenCard = new Set<string>()
    cat.cards.forEach((card, ki) => {
      const kpath: Path = [...cpath, 'cards', ki]
      if (seenCard.has(card.id)) add('error', 'pack.duplicateId', [...kpath, 'id'], { id: card.id, kind: 'card' })
      seenCard.add(card.id)
      checkText(card.text, [...kpath, 'text'])
      checkRanges(card.text, [...kpath, 'text'])
      if (new Set(card.tags).size !== card.tags.length) add('warning', 'pack.duplicateTag', [...kpath, 'tags'])
      if (card.image && opts.images && !opts.images.has(card.image))
        add('warning', 'pack.missingImage', [...kpath, 'image'], { file: card.image })
      if (card.requires) checkCondition(card.requires, [...kpath, 'requires'], 1, { pack, categoryIndex, ownIndex: ci }, add)
    })
  })
}

interface CondCtx {
  pack: Pack
  categoryIndex: Map<string, number>
  ownIndex: number
}

function checkCondition(c: Condition, path: Path, depth: number, ctx: CondCtx, add: Add): void {
  if (depth > PACK_LIMITS.maxConditionDepth) {
    add('error', 'pack.conditionTooDeep', path, { max: PACK_LIMITS.maxConditionDepth })
    return
  }
  const refCategory = (id: string, at: Path) => {
    const idx = ctx.categoryIndex.get(id)
    if (idx === undefined) {
      add('error', 'pack.unknownCategory', at, { id })
      return undefined
    }
    if (idx >= ctx.ownIndex) add('warning', 'pack.requiresLaterCategory', at, { id })
    return idx
  }
  switch (c.type) {
    case 'all':
    case 'any':
      c.of.forEach((sub, i) => checkCondition(sub, [...path, 'of', i], depth + 1, ctx, add))
      return
    case 'not':
      checkCondition(c.of, [...path, 'of'], depth + 1, ctx, add)
      return
    case 'hasTag':
      if (c.category !== undefined) refCategory(c.category, [...path, 'category'])
      return
    case 'hasCard': {
      const idx = refCategory(c.category, [...path, 'category'])
      if (idx !== undefined && !ctx.pack.categories[idx]!.cards.some((k) => k.id === c.card))
        add('error', 'pack.unknownCard', [...path, 'card'], { category: c.category, id: c.card })
      return
    }
    case 'playerCount':
    case 'aliveCount':
      if (c.min !== undefined && c.max !== undefined && c.min > c.max)
        add('error', 'pack.minGreaterThanMax', path, { min: c.min, max: c.max })
      return
    case 'bunkerHasTag':
    case 'chance':
      return
  }
}

// ───────────────────────── помощники ─────────────────────────

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function getAt(root: unknown, path: Path): unknown {
  let cur: unknown = root
  for (const seg of path) {
    if (cur === null || typeof cur !== 'object') return undefined
    cur = (cur as Record<string | number, unknown>)[seg]
  }
  return cur
}

function whereOf(raw: unknown, path: Path): PackIssue['where'] | undefined {
  if (path[0] === 'catastrophes' && typeof path[1] === 'number') {
    const c = getAt(raw, ['catastrophes', path[1]])
    return isObject(c) && typeof c['id'] === 'string' ? { catastrophe: c['id'] } : undefined
  }
  if (path[0] === 'bunker' && path[1] === 'cards' && typeof path[2] === 'number') {
    const c = getAt(raw, ['bunker', 'cards', path[2]])
    return isObject(c) && typeof c['id'] === 'string' ? { category: 'bunker', card: c['id'] } : undefined
  }
  if (path[0] !== 'categories' || typeof path[1] !== 'number') return undefined
  const cat = getAt(raw, ['categories', path[1]])
  const where: NonNullable<PackIssue['where']> = {}
  if (isObject(cat) && typeof cat['id'] === 'string') where.category = cat['id']
  if (path[2] === 'cards' && typeof path[3] === 'number') {
    const card = getAt(raw, ['categories', path[1], 'cards', path[3]])
    if (isObject(card) && typeof card['id'] === 'string') where.card = card['id']
  }
  return Object.keys(where).length > 0 ? where : undefined
}

function locate(map: SourceMap | undefined, path: Path) {
  if (!map) return undefined
  for (let n = path.length; n >= 0; n--) {
    const hit = map.get(formatPath(path.slice(0, n)))
    if (hit) return { line: hit.line, column: hit.column }
  }
  return undefined
}

function describe(v: unknown): string {
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'array'
  if (typeof v === 'number' && Number.isNaN(v)) return 'NaN'
  return typeof v
}

function describeValue(v: unknown): string {
  const s = typeof v === 'string' ? v : JSON.stringify(v) ?? String(v)
  return s.length > 60 ? `${s.slice(0, 60)}…` : s
}

/** Итеративная проверка глубины — защита от переполнения стека на злонамеренных файлах. */
function depthExceeds(root: unknown, max: number): boolean {
  const stack: [unknown, number][] = [[root, 0]]
  while (stack.length > 0) {
    const [v, d] = stack.pop()!
    if (v === null || typeof v !== 'object') continue
    if (d > max) return true
    for (const child of Object.values(v as object)) stack.push([child, d + 1])
  }
  return false
}
