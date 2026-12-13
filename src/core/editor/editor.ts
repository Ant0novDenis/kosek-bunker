import type { Card, Category, LocalizedText, Pack } from '../pack/types'

/** Операция над черновиком пака (редактор v1: свойства пака, категории, карты). */
export type EditOp =
  | { type: 'setMeta'; patch: Partial<Pick<Pack, 'id' | 'version' | 'author' | 'languages' | 'name' | 'description'>> }
  | { type: 'addCategory' }
  | { type: 'removeCategory'; index: number }
  | { type: 'moveCategory'; index: number; to: number }
  | { type: 'updateCategory'; index: number; patch: Partial<Omit<Category, 'cards'>> }
  | { type: 'addCard'; category: number }
  | { type: 'removeCard'; category: number; index: number }
  | { type: 'moveCard'; category: number; index: number; to: number }
  | { type: 'updateCard'; category: number; index: number; patch: Partial<Card> }
  | { type: 'setText'; target: TextTarget; lang: string; value: string }
  /** Общие операции по пути — для разделов редактора механик. */
  | { type: 'setAt'; path: PathSeg[]; value: unknown }
  | { type: 'insertAt'; path: PathSeg[]; value: unknown; index?: number }
  | { type: 'removeAt'; path: PathSeg[]; index: number; dropIfEmpty?: boolean }
  | { type: 'moveAt'; path: PathSeg[]; from: number; to: number }

export type PathSeg = string | number

/** Куда пишется локализуемый текст. */
export type TextTarget =
  | { kind: 'packName' }
  | { kind: 'packDescription' }
  | { kind: 'categoryName'; category: number }
  | { kind: 'cardText'; category: number; index: number }

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T
const inRange = (arr: readonly unknown[], i: number) => Number.isInteger(i) && i >= 0 && i < arr.length

function move<T>(arr: T[], from: number, to: number): boolean {
  if (!inRange(arr, from) || !inRange(arr, to)) return false
  const [x] = arr.splice(from, 1)
  arr.splice(to, 0, x!)
  return true
}

function setLocalized(text: LocalizedText | undefined, lang: string, value: string): LocalizedText {
  const out = { ...(text ?? {}) }
  if (value === '') delete out[lang]
  else out[lang] = value
  return out
}

const emptyText = (langs: string[]): LocalizedText => Object.fromEntries(langs.map((l) => [l, '']))

/** Применить операцию; исходный пак не меняется. Неверные индексы — без изменений. */
export function applyEdit(pack: Pack, op: EditOp): Pack {
  const p = clone(pack)
  const cat = (i: number) => (inRange(p.categories, i) ? p.categories[i] : undefined)
  switch (op.type) {
    case 'setMeta':
      Object.assign(p, op.patch)
      return p
    case 'addCategory': {
      const id = uniqueId('category', p.categories.map((c) => c.id))
      p.categories.push({ id, name: emptyText(p.languages), firstRound: false, perPlayer: 1, cards: [{ id: 'card', text: emptyText(p.languages), tags: [], weight: 1 }] })
      return p
    }
    case 'removeCategory':
      if (!inRange(p.categories, op.index)) return pack
      p.categories.splice(op.index, 1)
      return p
    case 'moveCategory':
      return move(p.categories, op.index, op.to) ? p : pack
    case 'updateCategory': {
      const c = cat(op.index)
      if (!c) return pack
      Object.assign(c, op.patch)
      return p
    }
    case 'addCard': {
      const c = cat(op.category)
      if (!c) return pack
      c.cards.push({ id: uniqueId('card', c.cards.map((k) => k.id)), text: emptyText(p.languages), tags: [], weight: 1 })
      return p
    }
    case 'removeCard': {
      const c = cat(op.category)
      if (!c || !inRange(c.cards, op.index)) return pack
      c.cards.splice(op.index, 1)
      return p
    }
    case 'moveCard': {
      const c = cat(op.category)
      return c && move(c.cards, op.index, op.to) ? p : pack
    }
    case 'updateCard': {
      const c = cat(op.category)
      if (!c || !inRange(c.cards, op.index)) return pack
      Object.assign(c.cards[op.index]!, op.patch)
      return p
    }
    case 'setAt': {
      // Недостающий последний объект (например, необязательный текст) создаётся по ходу.
      const parentPath = op.path.slice(0, -1)
      const last = parentPath.at(-1)
      if (op.value !== undefined && typeof last === 'string' && getPath(p, parentPath) === undefined) {
        const grand = getPath(p, parentPath.slice(0, -1))
        if (isContainer(grand) && !Array.isArray(grand)) (grand as Record<string, unknown>)[last] = {}
      }
      const parent = getPath(p, parentPath)
      const key = op.path.at(-1)
      if (!isContainer(parent) || key === undefined) return pack
      const obj = parent as Record<PathSeg, unknown>
      const isText = typeof op.value === 'string' && Object.values(obj).every((v) => typeof v === 'string')
      if (op.value === undefined || (op.value === '' && isText && !Array.isArray(parent))) {
        delete obj[key]
        // Стёрли последний язык необязательного текста — убираем пустой объект целиком.
        const grand = getPath(p, parentPath.slice(0, -1))
        if (isText && Object.keys(obj).length === 0 && typeof last === 'string' && isContainer(grand) && !Array.isArray(grand)) {
          delete (grand as Record<string, unknown>)[last]
        }
      } else obj[key] = op.value
      return p
    }
    case 'insertAt': {
      const list = getPath(p, op.path)
      if (!Array.isArray(list)) return pack
      list.splice(op.index ?? list.length, 0, op.value)
      return p
    }
    case 'removeAt': {
      const list = getPath(p, op.path)
      if (!Array.isArray(list) || !inRange(list, op.index)) return pack
      list.splice(op.index, 1)
      if (op.dropIfEmpty && list.length === 0) {
        const parent = getPath(p, op.path.slice(0, -1)) as Record<PathSeg, unknown>
        delete parent[op.path.at(-1)!]
      }
      return p
    }
    case 'moveAt': {
      const list = getPath(p, op.path)
      return Array.isArray(list) && move(list, op.from, op.to) ? p : pack
    }
    case 'setText': {
      const t = op.target
      if (t.kind === 'packName') p.name = setLocalized(p.name, op.lang, op.value)
      else if (t.kind === 'packDescription') {
        const d = setLocalized(p.description, op.lang, op.value)
        if (Object.keys(d).length) p.description = d
        else delete p.description
      } else if (t.kind === 'categoryName') {
        const c = cat(t.category)
        if (!c) return pack
        c.name = setLocalized(c.name, op.lang, op.value)
      } else {
        const c = cat(t.category)
        if (!c || !inRange(c.cards, t.index)) return pack
        c.cards[t.index]!.text = setLocalized(c.cards[t.index]!.text, op.lang, op.value)
      }
      return p
    }
  }
}

const isContainer = (v: unknown): v is object => typeof v === 'object' && v !== null

/** Значение по пути или undefined. */
export function getPath(root: unknown, path: readonly PathSeg[]): unknown {
  let cur: unknown = root
  for (const seg of path) {
    if (!isContainer(cur)) return undefined
    cur = (cur as Record<PathSeg, unknown>)[seg]
  }
  return cur
}

/** Свободный id на основе base: base, base-2, base-3… */
export function uniqueId(base: string, taken: readonly string[]): string {
  if (!taken.includes(base)) return base
  for (let n = 2; ; n++) if (!taken.includes(`${base}-${n}`)) return `${base}-${n}`
}

/** Стандартные категории «Бункера»: новый пак начинается с них. */
export const STANDARD_CATEGORIES: { id: string; ru: string; en: string; firstRound?: boolean }[] = [
  { id: 'biology', ru: 'Пол', en: 'Sex & age' },
  { id: 'body', ru: 'Телосложение', en: 'Build' },
  { id: 'trait', ru: 'Человеческая черта', en: 'Personality' },
  { id: 'profession', ru: 'Профессия', en: 'Profession', firstRound: true },
  { id: 'health', ru: 'Здоровье', en: 'Health' },
  { id: 'hobby', ru: 'Хобби/Увлечение', en: 'Hobby' },
  { id: 'phobia', ru: 'Фобия/Страх', en: 'Phobia' },
  { id: 'inventory', ru: 'Крупный инвентарь', en: 'Large inventory' },
  { id: 'baggage', ru: 'Рюкзак', en: 'Backpack' },
  { id: 'fact', ru: 'Дополнительное сведение', en: 'Extra info' },
]

/** Новый пак со стандартными категориями (по одной пустой карте — их и заполнять). */
export function newPack(id: string, languages: string[]): Pack {
  const name = (c: { ru: string; en: string }): LocalizedText =>
    Object.fromEntries(languages.map((l) => [l, l === 'ru' ? c.ru : l === 'en' ? c.en : '']))
  return {
    formatVersion: 1,
    id,
    version: '1.0.0',
    languages,
    name: emptyText(languages),
    categories: STANDARD_CATEGORIES.map((c) => ({
      id: c.id,
      name: name(c),
      firstRound: !!c.firstRound,
      perPlayer: 1,
      cards: [{ id: 'card', text: emptyText(languages), tags: [], weight: 1 }],
    })),
  }
}

export interface History {
  past: Pack[]
  present: Pack
  future: Pack[]
}

export const HISTORY_LIMIT = 200

export function createHistory(pack: Pack): History {
  return { past: [], present: pack, future: [] }
}

export function commit(h: History, op: EditOp): History {
  const next = applyEdit(h.present, op)
  if (next === h.present) return h
  return { past: [...h.past, h.present].slice(-HISTORY_LIMIT), present: next, future: [] }
}

export function undo(h: History): History {
  const prev = h.past.at(-1)
  if (!prev) return h
  return { past: h.past.slice(0, -1), present: prev, future: [h.present, ...h.future] }
}

export function redo(h: History): History {
  const [next, ...rest] = h.future
  if (!next) return h
  return { past: [...h.past, h.present], present: next, future: rest }
}

export type { LocalizedText }

/**
 * Перед проверкой и сохранением: пустые переводы убираются, если у текста есть хотя бы один
 * непустой язык (недостающий перевод — предупреждение, а не ошибка). Полностью пустой текст
 * остаётся как есть, чтобы проверка подсказала его заполнить.
 */
export function pruneEmptyTranslations(pack: Pack): Pack {
  const langs = new Set(pack.languages)
  const isText = (o: Record<string, unknown>) => {
    const keys = Object.keys(o)
    return keys.length > 0 && keys.every((k) => langs.has(k) && typeof o[k] === 'string')
  }
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk)
    if (v === null || typeof v !== 'object') return v
    const o = v as Record<string, unknown>
    if (isText(o)) {
      const filled = Object.entries(o).filter(([, t]) => (t as string).trim() !== '')
      return filled.length > 0 ? Object.fromEntries(filled) : { ...o }
    }
    return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, walk(x)]))
  }
  return walk(pack) as Pack
}
