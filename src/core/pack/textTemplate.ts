import type { LocalizedText } from './types'

/**
 * Диапазоны в тексте карты: `{18-90}` — случайное число при раздаче;
 * `{18-90|год|года|лет}` — с формами слова (3 формы — русские правила, 2 — английские).
 * Одно и то же число подставляется во все языки карты.
 */
const RANGE = /\{(\d{1,4})-(\d{1,4})((?:\|[^{}|]+){2,3})?\}/g

export interface RangeSlot {
  min: number
  max: number
  forms?: string[]
}

export function parseRanges(text: string): RangeSlot[] {
  return [...text.matchAll(RANGE)].map((m) => {
    const slot: RangeSlot = { min: Number(m[1]), max: Number(m[2]) }
    if (m[3]) slot.forms = m[3].slice(1).split('|')
    return slot
  })
}

export const hasRanges = (text: LocalizedText): boolean => Object.values(text).some((t) => parseRanges(t).length > 0)

/** Форма слова для числа: 3 формы (1 год, 2 года, 5 лет) или 2 (1 year, 5 years). */
export function plural(n: number, forms: readonly string[]): string {
  if (forms.length === 2) return n === 1 ? forms[0]! : forms[1]!
  const d10 = n % 10
  const d100 = n % 100
  if (d10 === 1 && d100 !== 11) return forms[0]!
  if (d10 >= 2 && d10 <= 4 && (d100 < 12 || d100 > 14)) return forms[1]!
  return forms[2] ?? forms[1]!
}

/** Текст с выпавшими числами; без чисел — диапазон «60–120 лет». */
export function renderText(text: string, rolls?: readonly number[]): string {
  let i = 0
  return text.replace(RANGE, (_m, a: string, b: string, f: string | undefined) => {
    const forms = f ? f.slice(1).split('|') : undefined
    const n = rolls?.[i++]
    if (n === undefined) return `${a}–${b}${forms ? ` ${plural(Number(b), forms)}` : ''}`
    return forms ? `${n} ${plural(n, forms)}` : String(n)
  })
}

export function renderLocalized(text: LocalizedText, rolls?: readonly number[]): LocalizedText {
  return Object.fromEntries(Object.entries(text).map(([l, t]) => [l, renderText(t, rolls)]))
}

/** Бросок чисел для карты (по первому тексту с диапазонами); undefined — диапазонов нет. */
export function rollRanges(text: LocalizedText, rng: { int(n: number): number }): number[] | undefined {
  const source = Object.values(text).find((t) => parseRanges(t).length > 0)
  if (!source) return undefined
  return parseRanges(source).map((r) => (r.max >= r.min ? r.min + rng.int(r.max - r.min + 1) : r.min))
}
