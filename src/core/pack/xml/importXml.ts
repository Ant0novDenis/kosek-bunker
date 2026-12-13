import { SaxesParser } from 'saxes'
import { formatPath, type PackIssue, type PackIssueCode } from '../issues'
import { PACK_LIMITS } from '../types'
import type { Pack } from '../types'
import { validatePack } from '../validate'

export interface XmlImportResult {
  pack?: Pack
  issues: PackIssue[]
}

interface XNode {
  name: string
  attrs: Record<string, string>
  children: XNode[]
  text: string
  line: number
  column: number
}

type Path = (string | number)[]
type Pos = { line: number; column: number }

const MAX_ELEMENT_DEPTH = 64

class Abort extends Error {}

/** Разбор XML-пака по формату docs/pack-xml.md. Никогда не бросает. */
export function importPackXml(xml: string): XmlImportResult {
  const issues: PackIssue[] = []
  try {
    // Строка JS — UTF-16; оценка размера в UTF-8 сверху: не больше 3 байт на символ, точная — ниже.
    const bytes = utf8Length(xml)
    if (bytes > PACK_LIMITS.maxFileBytes) {
      issues.push({ severity: 'error', code: 'file.tooLarge', path: [], params: { size: bytes, max: PACK_LIMITS.maxFileBytes } })
      return { issues }
    }
    const root = parseTree(xml, issues)
    if (!root) return { issues }
    if (root.name !== 'pack') {
      issues.push({ severity: 'error', code: 'xml.wrongRoot', path: [], params: { name: root.name }, line: root.line, column: root.column })
      return { issues }
    }
    const conv = new Converter(issues)
    const raw = conv.pack(root)
    const result = validatePack(raw, { sourceMap: conv.sourceMap })
    const all = [...issues, ...result.issues]
    const hasError = all.some((i) => i.severity === 'error')
    return hasError || !result.pack ? { issues: all } : { pack: result.pack, issues: all }
  } catch (e) {
    issues.push({ severity: 'error', code: 'xml.malformed', path: [], params: { reason: e instanceof Error ? e.message : String(e) } })
    return { issues }
  }
}

// ───────────────────────── разбор в дерево ─────────────────────────

function parseTree(xml: string, issues: PackIssue[]): XNode | undefined {
  const parser = new SaxesParser({ position: true })
  const stack: XNode[] = []
  let root: XNode | undefined
  let startPos: Pos = { line: 1, column: 1 }
  const fail = (code: PackIssueCode, params?: PackIssue['params']) => {
    issues.push({ severity: 'error', code, path: [], ...(params ? { params } : {}), line: parser.line, column: parser.column })
    throw new Abort()
  }

  parser.on('doctype', () => fail('xml.doctypeForbidden'))
  parser.on('error', (e) => fail('xml.malformed', { reason: e.message.replace(/^[^:]*:\d+:\d+:\s*/, '') }))
  parser.on('opentagstart', (t) => {
    startPos = { line: parser.line, column: Math.max(1, parser.column - t.name.length - 1) }
  })
  parser.on('opentag', (t) => {
    if (stack.length >= MAX_ELEMENT_DEPTH) fail('xml.tooDeep', { max: MAX_ELEMENT_DEPTH })
    const node: XNode = { name: t.name, attrs: { ...(t.attributes as Record<string, string>) }, children: [], text: '', ...startPos }
    const parent = stack.at(-1)
    if (parent) parent.children.push(node)
    else root = node
    stack.push(node)
  })
  parser.on('closetag', () => {
    stack.pop()
  })
  const onText = (text: string) => {
    const cur = stack.at(-1)
    if (cur) cur.text += text
  }
  parser.on('text', onText)
  parser.on('cdata', onText)

  try {
    parser.write(xml).close()
  } catch (e) {
    if (e instanceof Abort) return undefined
    throw e
  }
  if (!root) {
    issues.push({ severity: 'error', code: 'xml.malformed', path: [], params: { reason: 'no root element' }, line: 1, column: 1 })
    return undefined
  }
  return root
}

// ───────────────────────── дерево → модель ─────────────────────────

const CONDITION_ELEMENTS: Record<string, readonly string[]> = {
  all: [],
  any: [],
  not: [],
  hasTag: ['tag', 'category'],
  hasCard: ['category', 'card'],
  bunkerHasTag: ['tag'],
  playerCount: ['min', 'max'],
  aliveCount: ['min', 'max'],
  chance: ['p'],
}
/** Атрибуты эффектов карт действий. Неизвестный эффект → ошибка схемы с номером строки. */
const EFFECT_ATTRS: Record<string, string[]> = {
  swapCategory: ['category'],
  revealCategory: ['category'],
  rerollCategory: ['category', 'tag'],
  stealCard: ['category'],
  shuffleCategory: ['category'],
  immunity: [],
  doubleVote: [],
  cancelVote: [],
  changeSeats: ['delta'],
  exile: [],
  giveActionCard: [],
  revealBunkerCard: [],
}
const NUMERIC_ATTRS = new Set(['min', 'max', 'p', 'weight', 'perPlayer', 'format'])

class Converter {
  readonly sourceMap = new Map<string, Pos>()
  private defaultLang = 'ru'

  constructor(private readonly issues: PackIssue[]) {}

  pack(root: XNode): Record<string, unknown> {
    this.mark([], root)
    this.attrs(root, ['format', 'id', 'version', 'languages', 'author'], true)
    const languages = (root.attrs['languages'] ?? '').split(/\s+/).filter(Boolean)
    this.defaultLang = languages[0] ?? 'ru'
    const raw: Record<string, unknown> = { formatVersion: root.attrs['format'] !== undefined ? num(root.attrs['format']) : 1 }
    copy(raw, 'id', root.attrs['id'])
    copy(raw, 'version', root.attrs['version'])
    if (root.attrs['languages'] !== undefined) raw['languages'] = languages
    copy(raw, 'author', root.attrs['author'])
    this.noText(root)

    const categories: unknown[] = []
    const catastrophes: unknown[] = []
    const actionCards: unknown[] = []
    const threats: unknown[] = []
    const events: unknown[] = []
    const names: XNode[] = []
    const descriptions: XNode[] = []
    for (const child of root.children) {
      if (child.name === 'name') names.push(child)
      else if (child.name === 'description') descriptions.push(child)
      else if (child.name === 'category') categories.push(this.category(child, ['categories', categories.length]))
      else if (child.name === 'catastrophe') catastrophes.push(this.catastrophe(child, ['catastrophes', catastrophes.length]))
      else if (child.name === 'bunker') raw['bunker'] = this.bunker(child, ['bunker'])
      else if (child.name === 'actionCard') actionCards.push(this.actionCard(child, ['actionCards', actionCards.length]))
      else if (child.name === 'threat') threats.push(this.threat(child, ['threats', threats.length]))
      else if (child.name === 'finale') raw['finale'] = this.finale(child, ['finale'])
      else if (child.name === 'event') events.push(this.event(child, ['events', events.length]))
      else this.unknownElement(child, root)
    }
    if (catastrophes.length) raw['catastrophes'] = catastrophes
    if (actionCards.length) raw['actionCards'] = actionCards
    if (threats.length) raw['threats'] = threats
    if (events.length) raw['events'] = events
    if (names.length) raw['name'] = this.localized(names, ['name'])
    if (descriptions.length) raw['description'] = this.localized(descriptions, ['description'])
    raw['categories'] = categories
    return raw
  }

  private category(node: XNode, path: Path): Record<string, unknown> {
    this.mark(path, node)
    this.attrs(node, ['id', 'firstRound', 'perPlayer'])
    this.noText(node)
    const raw: Record<string, unknown> = {}
    copy(raw, 'id', node.attrs['id'])
    if (node.attrs['firstRound'] !== undefined) raw['firstRound'] = bool(node.attrs['firstRound'])
    if (node.attrs['perPlayer'] !== undefined) raw['perPlayer'] = num(node.attrs['perPlayer'])
    const names: XNode[] = []
    const cards: unknown[] = []
    for (const child of node.children) {
      if (child.name === 'name') names.push(child)
      else if (child.name === 'card') cards.push(this.card(child, [...path, 'cards', cards.length]))
      else this.unknownElement(child, node)
    }
    if (names.length) raw['name'] = this.localized(names, [...path, 'name'])
    raw['cards'] = cards
    return raw
  }

  private catastrophe(node: XNode, path: Path): Record<string, unknown> {
    this.mark(path, node)
    this.attrs(node, ['id', 'tags', 'weight'])
    this.noText(node)
    const raw = this.tagged(node)
    const titles: XNode[] = []
    const texts: XNode[] = []
    const intros: XNode[] = []
    for (const child of node.children) {
      if (child.name === 'title') titles.push(child)
      else if (child.name === 'text') texts.push(child)
      else if (child.name === 'intro') intros.push(child)
      else this.unknownElement(child, node)
    }
    if (titles.length) raw['title'] = this.localized(titles, [...path, 'title'])
    if (texts.length) raw['text'] = this.localized(texts, [...path, 'text'])
    if (intros.length) raw['intro'] = this.localized(intros, [...path, 'intro'])
    return raw
  }

  private titled(node: XNode, path: Path, raw: Record<string, unknown>, extra: (child: XNode) => boolean) {
    const titles: XNode[] = []
    const texts: XNode[] = []
    for (const child of node.children) {
      if (child.name === 'title') titles.push(child)
      else if (child.name === 'text') texts.push(child)
      else if (!extra(child)) this.unknownElement(child, node)
    }
    if (titles.length) raw['title'] = this.localized(titles, [...path, 'title'])
    if (texts.length) raw['text'] = this.localized(texts, [...path, 'text'])
  }

  private effectList(node: XNode, path: Path): unknown[] {
    this.mark(path, node)
    this.attrs(node, [])
    this.noText(node)
    return node.children.map((e, k) => {
      const epath: Path = [...path, k]
      this.mark(epath, e)
      this.attrs(e, EFFECT_ATTRS[e.name] ?? [])
      this.noText(e)
      for (const c of e.children) this.unknownElement(c, e)
      const out: Record<string, unknown> = { type: e.name }
      for (const a of EFFECT_ATTRS[e.name] ?? []) {
        const v = e.attrs[a]
        if (v !== undefined) out[a] = a === 'delta' ? num(v) : v
      }
      return out
    })
  }

  private event(node: XNode, path: Path): Record<string, unknown> {
    this.mark(path, node)
    this.attrs(node, ['id', 'weight', 'rounds', 'participant'])
    this.noText(node)
    const raw: Record<string, unknown> = {}
    copy(raw, 'id', node.attrs['id'])
    if (node.attrs['weight'] !== undefined) raw['weight'] = num(node.attrs['weight'])
    if (node.attrs['rounds'] !== undefined) raw['rounds'] = node.attrs['rounds'].split(/\s+/).filter(Boolean).map(num)
    copy(raw, 'participant', node.attrs['participant'])
    const success: XNode[] = []
    const fail: XNode[] = []
    this.titled(node, path, raw, (child) => {
      if (child.name === 'check') {
        this.mark([...path, 'check'], child)
        this.attrs(child, [])
        this.noText(child)
        const c = this.single(child, [...path, 'check'])
        if (c !== undefined) raw['check'] = c
        return true
      }
      if (child.name === 'onSuccess' || child.name === 'onFail') {
        raw[child.name] = this.effectList(child, [...path, child.name])
        return true
      }
      if (child.name === 'successText') return success.push(child) > 0
      if (child.name === 'failText') return fail.push(child) > 0
      return false
    })
    if (success.length) raw['successText'] = this.localized(success, [...path, 'successText'])
    if (fail.length) raw['failText'] = this.localized(fail, [...path, 'failText'])
    return raw
  }

  private actionCard(node: XNode, path: Path): Record<string, unknown> {
    this.mark(path, node)
    this.attrs(node, ['id', 'weight', 'target', 'phases'])
    this.noText(node)
    const raw = this.tagged(node)
    if (node.attrs['target'] !== undefined) raw['target'] = node.attrs['target']
    if (node.attrs['phases'] !== undefined) raw['phases'] = node.attrs['phases'].split(/\s+/).filter(Boolean)
    this.titled(node, path, raw, (child) => {
      if (child.name !== 'effects') return false
      this.mark([...path, 'effects'], child)
      this.attrs(child, [])
      this.noText(child)
      raw['effects'] = child.children.map((e, k) => {
        const epath: Path = [...path, 'effects', k]
        this.mark(epath, e)
        this.attrs(e, EFFECT_ATTRS[e.name] ?? [])
        this.noText(e)
        for (const c of e.children) this.unknownElement(c, e)
        const out: Record<string, unknown> = { type: e.name }
        for (const a of EFFECT_ATTRS[e.name] ?? []) {
          const v = e.attrs[a]
          if (v !== undefined) out[a] = a === 'delta' ? num(v) : v
        }
        return out
      })
      return true
    })
    return raw
  }

  private threat(node: XNode, path: Path): Record<string, unknown> {
    this.mark(path, node)
    this.attrs(node, ['id', 'weight'])
    this.noText(node)
    const raw: Record<string, unknown> = {}
    copy(raw, 'id', node.attrs['id'])
    if (node.attrs['weight'] !== undefined) raw['weight'] = num(node.attrs['weight'])
    this.titled(node, path, raw, (child) => {
      if (child.name !== 'counter') return false
      this.mark([...path, 'counter'], child)
      this.attrs(child, [])
      this.noText(child)
      const c = this.single(child, [...path, 'counter'])
      if (c !== undefined) raw['counter'] = c
      return true
    })
    return raw
  }

  private finale(node: XNode, path: Path): Record<string, unknown> {
    this.mark(path, node)
    this.attrs(node, [])
    this.noText(node)
    const keys = ['bunkerSurvived', 'bunkerDied', 'outsideSurvived', 'outsideDied']
    const groups = new Map<string, XNode[]>()
    for (const child of node.children) {
      if (keys.includes(child.name)) groups.set(child.name, [...(groups.get(child.name) ?? []), child])
      else this.unknownElement(child, node)
    }
    return Object.fromEntries([...groups].map(([k, nodes]) => [k, this.localized(nodes, [...path, k])]))
  }

  private bunker(node: XNode, path: Path): Record<string, unknown> {
    this.mark(path, node)
    this.attrs(node, ['area', 'stay', 'supplies'])
    this.noText(node)
    const raw: Record<string, unknown> = {}
    for (const key of ['area', 'stay', 'supplies']) {
      const v = node.attrs[key]
      if (v !== undefined) raw[key] = range(v)
      this.mark([...path, key], node)
    }
    const cards: unknown[] = []
    for (const child of node.children) {
      if (child.name !== 'card') {
        this.unknownElement(child, node)
        continue
      }
      const cpath: Path = [...path, 'cards', cards.length]
      this.mark(cpath, child)
      this.attrs(child, ['id', 'tags', 'weight'])
      const c = this.tagged(child)
      const texts = child.children.filter((x) => x.name === 'text')
      for (const x of child.children) if (x.name !== 'text') this.unknownElement(x, child)
      const inline = collapse(child.text)
      if (texts.length) c['text'] = this.localized(texts, [...cpath, 'text'])
      else if (inline) c['text'] = { [this.defaultLang]: inline }
      cards.push(c)
    }
    raw['cards'] = cards
    return raw
  }

  /** id, tags, weight — общие атрибуты карт и катастроф. */
  private tagged(node: XNode): Record<string, unknown> {
    const raw: Record<string, unknown> = {}
    copy(raw, 'id', node.attrs['id'])
    if (node.attrs['tags'] !== undefined) raw['tags'] = node.attrs['tags'].split(/\s+/).filter(Boolean)
    if (node.attrs['weight'] !== undefined) raw['weight'] = num(node.attrs['weight'])
    return raw
  }

  private card(node: XNode, path: Path): Record<string, unknown> {
    this.mark(path, node)
    this.attrs(node, ['id', 'tags', 'weight', 'image'])
    const raw: Record<string, unknown> = {}
    copy(raw, 'id', node.attrs['id'])
    if (node.attrs['tags'] !== undefined) raw['tags'] = node.attrs['tags'].split(/\s+/).filter(Boolean)
    if (node.attrs['weight'] !== undefined) raw['weight'] = num(node.attrs['weight'])
    copy(raw, 'image', node.attrs['image'])

    const texts: XNode[] = []
    for (const child of node.children) {
      if (child.name === 'text') texts.push(child)
      else if (child.name === 'requires') {
        this.mark([...path, 'requires'], child)
        this.attrs(child, [])
        this.noText(child)
        const cond = this.single(child, [...path, 'requires'])
        if (cond !== undefined) raw['requires'] = cond
      } else this.unknownElement(child, node)
    }
    const inline = collapse(node.text)
    if (texts.length) {
      if (inline) this.issue('error', 'xml.unexpectedText', node, { element: 'card' })
      raw['text'] = this.localized(texts, [...path, 'text'])
    } else if (inline) {
      raw['text'] = { [this.defaultLang]: inline }
    }
    return raw
  }

  /** Ровно одно вложенное условие (для <requires> и <not>). */
  private single(node: XNode, path: Path): unknown {
    if (node.children.length !== 1) {
      this.issue('error', 'xml.expectedOneCondition', node, { element: node.name, count: node.children.length })
      return node.children.length > 0 ? this.condition(node.children[0]!, path) : undefined
    }
    return this.condition(node.children[0]!, path)
  }

  private condition(node: XNode, path: Path): unknown {
    const allowed = CONDITION_ELEMENTS[node.name]
    if (!allowed) {
      this.unknownElement(node, { name: 'requires' } as XNode)
      return { type: node.name }
    }
    this.mark(path, node)
    this.attrs(node, allowed)
    this.noText(node)
    const raw: Record<string, unknown> = { type: node.name }
    if (node.name === 'all' || node.name === 'any') {
      raw['of'] = node.children.map((c, i) => this.condition(c, [...path, 'of', i]))
    } else if (node.name === 'not') {
      raw['of'] = this.single(node, [...path, 'of'])
    } else {
      for (const child of node.children) this.unknownElement(child, node)
      for (const a of allowed) {
        const v = node.attrs[a]
        if (v !== undefined) raw[a] = NUMERIC_ATTRS.has(a) ? num(v) : v
      }
    }
    return raw
  }

  private localized(nodes: XNode[], path: Path): Record<string, string> {
    const out: Record<string, string> = {}
    for (const n of nodes) {
      this.attrs(n, ['lang'])
      for (const c of n.children) this.unknownElement(c, n)
      const lang = n.attrs['lang'] ?? this.defaultLang
      if (lang in out) {
        this.issue('error', 'xml.duplicateTranslation', n, { lang, element: n.name })
        continue
      }
      out[lang] = collapse(n.text)
      this.mark([...path, lang], n)
    }
    if (nodes[0]) this.mark(path, nodes[0])
    return out
  }

  private attrs(node: XNode, allowed: readonly string[], isRoot = false) {
    for (const name of Object.keys(node.attrs)) {
      if (allowed.includes(name)) continue
      if (isRoot && (name === 'xmlns' || name.startsWith('xmlns:') || name.startsWith('xsi:'))) continue
      this.issue('error', 'xml.unknownAttribute', node, { name, element: node.name })
    }
  }

  private noText(node: XNode) {
    if (collapse(node.text)) this.issue('error', 'xml.unexpectedText', node, { element: node.name })
  }

  private unknownElement(node: XNode, parent: Pick<XNode, 'name'>) {
    this.issue('error', 'xml.unknownElement', node, { name: node.name, parent: parent.name })
  }

  private issue(severity: PackIssue['severity'], code: PackIssueCode, node: XNode, params?: PackIssue['params']) {
    this.issues.push({ severity, code, path: [], ...(params ? { params } : {}), line: node.line, column: node.column })
  }

  private mark(path: Path, node: XNode) {
    this.sourceMap.set(formatPath(path), { line: node.line, column: node.column })
  }
}

function copy(target: Record<string, unknown>, key: string, value: string | undefined) {
  if (value !== undefined) target[key] = value
}

/** Число, если строка похожа на число; иначе строка (тогда проверка схемы скажет, что не так). */
function num(s: string): number | string {
  const t = s.trim()
  return /^-?(\d+(\.\d*)?|\.\d+)([eE][-+]?\d+)?$/.test(t) ? Number(t) : s
}

/** «40-120» → {min: 40, max: 120}; «12» → {min: 12, max: 12}; иначе строка (ошибку покажет схема). */
function range(s: string): { min: number | string; max: number | string } | string {
  const m = /^\s*(\d+)\s*(?:[-–]\s*(\d+))?\s*$/.exec(s)
  if (!m) return s
  const min = Number(m[1])
  return { min, max: m[2] !== undefined ? Number(m[2]) : min }
}

function bool(s: string): boolean | string {
  const t = s.trim().toLowerCase()
  if (t === 'true' || t === '1') return true
  if (t === 'false' || t === '0') return false
  return s
}

function collapse(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

function utf8Length(s: string): number {
  let n = 0
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    if (c < 0x80) n += 1
    else if (c < 0x800) n += 2
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4
      i++
    } else n += 3
  }
  return n
}
