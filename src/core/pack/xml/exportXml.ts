import type { Card, Category, Condition, Effect, LocalizedText, Pack } from '../types'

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
  for (const c of pack.catastrophes ?? []) {
    out.push('')
    out.push(`${ind(1)}<catastrophe${attrs([['id', c.id], ['tags', c.tags.length ? c.tags.join(' ') : undefined], ['weight', c.weight !== 1 ? String(c.weight) : undefined]])}>`)
    texts(out, 2, 'title', c.title, pack.languages)
    texts(out, 2, 'text', c.text, pack.languages)
    if (c.intro) texts(out, 2, 'intro', c.intro, pack.languages)
    out.push(`${ind(1)}</catastrophe>`)
  }
  if (pack.bunker) {
    const b = pack.bunker
    const r = (x: { min: number; max: number }) => (x.min === x.max ? String(x.min) : `${x.min}-${x.max}`)
    out.push('')
    out.push(`${ind(1)}<bunker${attrs([['area', r(b.area)], ['stay', r(b.stay)], ['supplies', r(b.supplies)]])}>`)
    for (const c of b.cards) {
      out.push(`${ind(2)}<card${attrs([['id', c.id], ['tags', c.tags.length ? c.tags.join(' ') : undefined], ['weight', c.weight !== 1 ? String(c.weight) : undefined]])}>`)
      texts(out, 3, 'text', c.text, pack.languages)
      out.push(`${ind(2)}</card>`)
    }
    out.push(`${ind(1)}</bunker>`)
  }
  for (const a of pack.actionCards ?? []) {
    out.push('')
    out.push(
      `${ind(1)}<actionCard${attrs([
        ['id', a.id],
        ['target', a.target !== 'none' ? a.target : undefined],
        ['phases', a.phases.length === 1 && a.phases[0] === 'any' ? undefined : a.phases.join(' ')],
        ['weight', a.weight !== 1 ? String(a.weight) : undefined],
      ])}>`,
    )
    texts(out, 2, 'title', a.title, pack.languages)
    texts(out, 2, 'text', a.text, pack.languages)
    out.push(`${ind(2)}<effects>`)
    for (const e of a.effects) effectXml(out, 3, e)
    out.push(`${ind(2)}</effects>`)
    out.push(`${ind(1)}</actionCard>`)
  }
  for (const th of pack.threats ?? []) {
    out.push('')
    out.push(`${ind(1)}<threat${attrs([['id', th.id], ['weight', th.weight !== 1 ? String(th.weight) : undefined]])}>`)
    texts(out, 2, 'title', th.title, pack.languages)
    texts(out, 2, 'text', th.text, pack.languages)
    out.push(`${ind(2)}<counter>`)
    condition(out, 3, th.counter)
    out.push(`${ind(2)}</counter>`)
    out.push(`${ind(1)}</threat>`)
  }
  if (pack.finale) {
    out.push('')
    out.push(`${ind(1)}<finale>`)
    for (const k of ['bunkerSurvived', 'bunkerDied', 'outsideSurvived', 'outsideDied'] as const) texts(out, 2, k, pack.finale[k], pack.languages)
    out.push(`${ind(1)}</finale>`)
  }
  for (const ev of pack.events ?? []) {
    out.push('')
    out.push(
      `${ind(1)}<event${attrs([
        ['id', ev.id],
        ['rounds', ev.rounds.join(' ')],
        ['participant', ev.participant !== 'random' ? ev.participant : undefined],
        ['weight', ev.weight !== 1 ? String(ev.weight) : undefined],
      ])}>`,
    )
    texts(out, 2, 'title', ev.title, pack.languages)
    texts(out, 2, 'text', ev.text, pack.languages)
    out.push(`${ind(2)}<check>`)
    condition(out, 3, ev.check)
    out.push(`${ind(2)}</check>`)
    for (const [tag, list, textTag, text] of [
      ['onSuccess', ev.onSuccess, 'successText', ev.successText],
      ['onFail', ev.onFail, 'failText', ev.failText],
    ] as const) {
      out.push(`${ind(2)}<${tag}>`)
      for (const e of list) effectXml(out, 3, e)
      out.push(`${ind(2)}</${tag}>`)
      if (text) texts(out, 2, textTag, text, pack.languages)
    }
    out.push(`${ind(1)}</event>`)
  }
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

function effectXml(out: string[], depth: number, e: Effect) {
  const list: [string, string | undefined][] = []
  if ('category' in e) list.push(['category', e.category])
  if ('tag' in e) list.push(['tag', e.tag])
  if ('delta' in e) list.push(['delta', String(e.delta)])
  out.push(`${ind(depth)}<${e.type}${attrs(list)} />`)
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
