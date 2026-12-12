import type { Card, Category, Condition, LocalizedText, Pack } from '../types'

/** Пак → XML (формат docs/pack-xml.md), значения по умолчанию опускаются. */
export function exportPackXml(pack: Pack): string {
  const out: string[] = ['<?xml version="1.0" encoding="UTF-8"?>']
  const rootAttrs = attrs([
    ['format', String(pack.formatVersion)],
    ['id', pack.id],
    ['version', pack.version],
    ['languages', pack.languages.join(' ')],
    ['author', pack.author],
  ])
  out.push(`<pack${rootAttrs}>`)
  texts(out, 1, 'name', pack.name, pack.languages)
  if (pack.description) texts(out, 1, 'description', pack.description, pack.languages)
  for (const cat of pack.categories) category(out, cat, pack.languages)
  out.push('</pack>')
  return out.join('\n') + '\n'
}

function category(out: string[], cat: Category, langs: string[]) {
  out.push('')
  out.push(
    `${ind(1)}<category${attrs([
      ['id', cat.id],
      ['firstRound', cat.firstRound ? 'true' : undefined],
      ['perPlayer', cat.perPlayer !== 1 ? String(cat.perPlayer) : undefined],
    ])}>`,
  )
  texts(out, 2, 'name', cat.name, langs)
  for (const card of cat.cards) cardXml(out, card, langs)
  out.push(`${ind(1)}</category>`)
}

function cardXml(out: string[], card: Card, langs: string[]) {
  out.push(
    `${ind(2)}<card${attrs([
      ['id', card.id],
      ['tags', card.tags.length ? card.tags.join(' ') : undefined],
      ['weight', card.weight !== 1 ? String(card.weight) : undefined],
      ['image', card.image],
    ])}>`,
  )
  texts(out, 3, 'text', card.text, langs)
  if (card.requires) {
    out.push(`${ind(3)}<requires>`)
    condition(out, 4, card.requires)
    out.push(`${ind(3)}</requires>`)
  }
  out.push(`${ind(2)}</card>`)
}

function condition(out: string[], depth: number, c: Condition) {
  switch (c.type) {
    case 'all':
    case 'any':
      out.push(`${ind(depth)}<${c.type}>`)
      for (const sub of c.of) condition(out, depth + 1, sub)
      out.push(`${ind(depth)}</${c.type}>`)
      return
    case 'not':
      out.push(`${ind(depth)}<not>`)
      condition(out, depth + 1, c.of)
      out.push(`${ind(depth)}</not>`)
      return
    case 'hasTag':
      out.push(`${ind(depth)}<hasTag${attrs([['tag', c.tag], ['category', c.category]])} />`)
      return
    case 'hasCard':
      out.push(`${ind(depth)}<hasCard${attrs([['category', c.category], ['card', c.card]])} />`)
      return
    case 'bunkerHasTag':
      out.push(`${ind(depth)}<bunkerHasTag${attrs([['tag', c.tag]])} />`)
      return
    case 'playerCount':
    case 'aliveCount':
      out.push(`${ind(depth)}<${c.type}${attrs([['min', opt(c.min)], ['max', opt(c.max)]])} />`)
      return
    case 'chance':
      out.push(`${ind(depth)}<chance${attrs([['p', String(c.p)]])} />`)
      return
  }
}

/** Тексты в порядке языков пака, затем прочие. */
function texts(out: string[], depth: number, tag: string, t: LocalizedText, langs: string[]) {
  const order = [...langs.filter((l) => l in t), ...Object.keys(t).filter((l) => !langs.includes(l))]
  for (const l of order) out.push(`${ind(depth)}<${tag} lang="${esc(l)}">${esc(t[l]!)}</${tag}>`)
}

const ind = (n: number) => '  '.repeat(n)
const opt = (n: number | undefined) => (n === undefined ? undefined : String(n))

function attrs(list: [string, string | undefined][]): string {
  return list
    .filter((a): a is [string, string] => a[1] !== undefined)
    .map(([k, v]) => ` ${k}="${esc(v)}"`)
    .join('')
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}
