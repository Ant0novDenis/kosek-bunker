import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CONDITION_TYPES, EFFECT_TYPES, type Condition } from '../src/core/pack/types'
import { exportPackXml } from '../src/core/pack/xml/exportXml'
import { importPackXml } from '../src/core/pack/xml/importXml'

const xml = readFileSync(new URL('../packs/standard/standard.xml', import.meta.url), 'utf8')
const result = importPackXml(xml)
const pack = result.pack!

function conditionTypes(c: Condition, out = new Set<string>()) {
  out.add(c.type)
  if (c.type === 'all' || c.type === 'any') c.of.forEach((s) => conditionTypes(s, out))
  if (c.type === 'not') conditionTypes(c.of, out)
  return out
}

describe('стандартный пак', () => {
  it('импортируется без ошибок и предупреждений', () => {
    expect(result.issues).toEqual([])
    expect(pack.id).toBe('standard')
  })

  it('файл в каноничном виде (совпадает с экспортом)', () => {
    expect(exportPackXml(pack)).toBe(xml.replace(/\r\n/g, '\n'))
  })

  it('десять категорий как в привычном «Бункере», профессия открывается в первом раунде', () => {
    expect(pack.categories.map((c) => [c.id, c.name.ru])).toEqual([
      ['biology', 'Пол'],
      ['body', 'Телосложение'],
      ['trait', 'Человеческая черта'],
      ['profession', 'Профессия'],
      ['health', 'Здоровье'],
      ['hobby', 'Хобби/Увлечение'],
      ['phobia', 'Фобия/Страх'],
      ['inventory', 'Крупный инвентарь'],
      ['baggage', 'Рюкзак'],
      ['fact', 'Дополнительное сведение'],
    ])
    expect(pack.categories.filter((c) => c.firstRound).map((c) => c.id)).toEqual(['profession'])
    expect(pack.categories.every((c) => c.perPlayer === 1)).toBe(true)
  })

  it('«Пол» — карты-шаблоны с возрастом: мужчины и женщины, 18–90 лет, возрастные теги', () => {
    const bio = pack.categories.find((c) => c.id === 'biology')!
    expect(bio.cards.map((k) => k.text.ru)).toEqual([
      'Женщина, {18-29|год|года|лет}', 'Женщина, {30-59|год|года|лет}', 'Женщина, {60-90|год|года|лет}',
      'Мужчина, {18-29|год|года|лет}', 'Мужчина, {30-59|год|года|лет}', 'Мужчина, {60-90|год|года|лет}',
    ])
    expect(bio.cards.map((k) => k.tags.join(' '))).toEqual(['женщина молодой', 'женщина взрослый', 'женщина пожилой', 'мужчина молодой', 'мужчина взрослый', 'мужчина пожилой'])
    expect(bio.cards.every((k) => /^(Woman|Man), \{\d+-\d+\}$/.test(k.text.en!))).toBe(true)
  })

  it('в каждой обычной категории 30–42 карты и хватает на 16 игроков', () => {
    for (const c of pack.categories.filter((x) => x.id !== 'biology')) {
      expect(c.cards.length, c.id).toBeGreaterThanOrEqual(Math.max(30, 16 * c.perPlayer))
      expect(c.cards.length, c.id).toBeLessThanOrEqual(42)
    }
  })

  it('все тексты есть на русском и английском', () => {
    const missing = pack.categories.flatMap((c) =>
      [c.name, ...c.cards.map((k) => k.text)].filter((t) => !t.ru || !t.en).map(() => c.id),
    )
    expect(missing).toEqual([])
  })

  it('8 катастроф и бункер с 15 картами, всё на двух языках', () => {
    expect(pack.catastrophes).toHaveLength(8)
    expect(pack.bunker?.cards).toHaveLength(15)
    const texts = [...pack.catastrophes!.flatMap((c) => [c.title, c.text]), ...pack.bunker!.cards.map((c) => c.text)]
    expect(texts.every((t) => t.ru && t.en)).toBe(true)
    expect(pack.bunker!.area.min).toBeLessThan(pack.bunker!.area.max)
  })

  it('в условиях раздачи используются all, any, not, hasTag, hasCard, playerCount, chance', () => {
    const used = new Set<string>()
    for (const c of pack.categories) for (const k of c.cards) if (k.requires) conditionTypes(k.requires, used)
    expect([...used].sort()).toEqual(['all', 'any', 'chance', 'hasCard', 'hasTag', 'not', 'playerCount'])
  })
})

describe('стандартный пак — карты действий, угрозы, финал', () => {
  it('20+ карт действий, и каждый из 12 эффектов встречается хотя бы раз', () => {
    expect(pack.actionCards!.length).toBeGreaterThanOrEqual(20)
    const used = new Set(pack.actionCards!.flatMap((a) => a.effects.map((e) => e.type)))
    expect([...EFFECT_TYPES].filter((e) => !used.has(e))).toEqual([])
  })

  it('10 угроз и тексты финала на двух языках', () => {
    expect(pack.threats).toHaveLength(10)
    const f = pack.finale!
    for (const t of [f.bunkerSurvived, f.bunkerDied, f.outsideSurvived, f.outsideDied, ...pack.threats!.flatMap((x) => [x.title, x.text]), ...pack.actionCards!.flatMap((a) => [a.title, a.text])])
      expect(Boolean(t.ru && t.en)).toBe(true)
  })

  it('в паке используется каждый вид условия', () => {
    const used = new Set<string>()
    for (const c of pack.categories) for (const k of c.cards) if (k.requires) conditionTypes(k.requires, used)
    for (const th of pack.threats!) conditionTypes(th.counter, used)
    expect([...CONDITION_TYPES].filter((c) => !used.has(c))).toEqual([])
  })
})

describe('стандартный пак — события', () => {
  it('4 события, все способы выбора участника', () => {
    expect(pack.events).toHaveLength(4)
    expect(new Set(pack.events!.map((e) => e.participant))).toEqual(new Set(['vote', 'volunteer', 'random', 'leader']))
  })
})

describe('стандартный пак — подводки и русские теги', () => {
  it('у каждой катастрофы есть подводка на двух языках', () => {
    for (const c of pack.catastrophes!) expect([c.id, !!c.intro?.ru, !!c.intro?.en]).toEqual([c.id, true, true])
  })
  it('все теги — по-русски', () => {
    const tags = new Set<string>()
    const walk = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(walk)
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) {
        if (k === 'tags') (x as string[]).forEach((t) => tags.add(t))
        else if (k === 'tag') tags.add(x as string)
        else walk(x)
      }
    }
    walk(pack)
    expect([...tags].filter((t) => !/^[а-яё-]+$/.test(t))).toEqual([])
  })
})
