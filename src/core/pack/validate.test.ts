import { describe, expect, it } from 'vitest'
import { clone, minimalPack } from './fixtures'
import { validatePack } from './validate'
import type { PackIssue } from './issues'

const codes = (issues: PackIssue[]) => issues.map((i) => i.code)
const find = (issues: PackIssue[], code: string) => issues.find((i) => i.code === code)

describe('validatePack — корректный пак', () => {
  it('принимает минимальный пак без проблем', () => {
    const r = validatePack(minimalPack())
    expect(r.issues).toEqual([])
    expect(r.pack?.id).toBe('test')
  })

  it('подставляет значения по умолчанию (tags, weight, firstRound, perPlayer)', () => {
    const raw = clone(minimalPack()) as unknown as Record<string, unknown>
    const cat = (raw.categories as unknown as Record<string, unknown>[])[0]!
    delete cat.firstRound
    delete cat.perPlayer
    const card = (cat.cards as unknown as Record<string, unknown>[])[0]!
    delete card.tags
    delete card.weight
    const r = validatePack(raw)
    expect(r.issues).toEqual([])
    expect(r.pack?.categories[0]).toMatchObject({ firstRound: false, perPlayer: 1 })
    expect(r.pack?.categories[0]?.cards[0]).toMatchObject({ tags: [], weight: 1 })
  })

  it('не бросает на мусоре', () => {
    for (const junk of [null, undefined, 42, 'строка', [], { a: 1 }]) {
      const r = validatePack(junk)
      expect(r.pack).toBeUndefined()
      expect(r.issues.length).toBeGreaterThan(0)
    }
  })
})

describe('validatePack — ошибки схемы', () => {
  it('отсутствующее обязательное поле → schema.required с путём', () => {
    const raw = clone(minimalPack()) as unknown as Record<string, unknown>
    delete raw.name
    const i = find(validatePack(raw).issues, 'schema.required')
    expect(i).toMatchObject({ severity: 'error', path: ['name'] })
  })

  it('неверный тип → schema.invalidType, с указанием категории и карты', () => {
    const raw = clone(minimalPack())
    ;(raw.categories[1]!.cards[4] as unknown as Record<string, unknown>).weight = 'много'
    const i = find(validatePack(raw).issues, 'schema.invalidType')
    expect(i).toMatchObject({
      path: ['categories', 1, 'cards', 4, 'weight'],
      params: { expected: 'number' },
      where: { category: 'profession', card: 'prof5' },
    })
  })

  it('неверный id → schema.invalidId', () => {
    const raw = clone(minimalPack())
    raw.categories[0]!.id = 'с пробелом'
    expect(codes(validatePack(raw).issues)).toContain('schema.invalidId')
  })

  it('неверный тег → schema.invalidTag', () => {
    const raw = clone(minimalPack())
    raw.categories[0]!.cards[0]!.tags = ['два слова']
    expect(codes(validatePack(raw).issues)).toContain('schema.invalidTag')
  })

  it('числа вне диапазона → schema.tooSmall / schema.tooBig', () => {
    const raw = clone(minimalPack())
    raw.categories[0]!.cards[0]!.weight = 0
    raw.categories[0]!.perPlayer = 99
    const r = validatePack(raw)
    expect(find(r.issues, 'schema.tooSmall')).toMatchObject({ path: ['categories', 0, 'cards', 0, 'weight'] })
    expect(find(r.issues, 'schema.tooBig')).toMatchObject({ path: ['categories', 0, 'perPlayer'], params: { max: 5 } })
  })

  it('пустой текст → schema.empty; слишком длинный → schema.tooLong', () => {
    const raw = clone(minimalPack())
    raw.categories[0]!.cards[0]!.text.ru = ''
    raw.categories[0]!.cards[1]!.text.ru = 'я'.repeat(1001)
    const r = validatePack(raw)
    expect(find(r.issues, 'schema.empty')).toMatchObject({ path: ['categories', 0, 'cards', 0, 'text', 'ru'] })
    expect(find(r.issues, 'schema.tooLong')).toMatchObject({ params: { max: 1000 } })
  })

  it('лишнее поле → schema.unknownKey (защита от опечаток)', () => {
    const raw = clone(minimalPack()) as unknown as Record<string, unknown>
    raw.catgories = []
    expect(find(validatePack(raw).issues, 'schema.unknownKey')).toMatchObject({ params: { key: 'catgories' } })
  })

  it('неизвестный тип условия → schema.unknownConditionType', () => {
    const raw = clone(minimalPack())
    ;(raw.categories[1]!.cards[0] as unknown as Record<string, unknown>).requires = { type: 'hasMagic' }
    expect(find(validatePack(raw).issues, 'schema.unknownConditionType')).toMatchObject({
      params: { value: 'hasMagic' },
    })
  })

  it('неподдерживаемая версия формата → schema.unsupportedFormat', () => {
    const raw = clone(minimalPack()) as unknown as Record<string, unknown>
    raw.formatVersion = 7
    expect(find(validatePack(raw).issues, 'schema.unsupportedFormat')).toMatchObject({
      params: { version: 7, supported: 1 },
    })
  })

  it('неверный код языка → schema.invalidLanguage', () => {
    const raw = clone(minimalPack())
    raw.languages = ['Russian']
    expect(codes(validatePack(raw).issues)).toContain('schema.invalidLanguage')
  })
})

describe('validatePack — смысловые ошибки', () => {
  it('повторяющиеся id категорий и карт → pack.duplicateId', () => {
    const raw = clone(minimalPack())
    raw.categories[1]!.id = 'biology'
    raw.categories[0]!.cards[1]!.id = 'bio1'
    const dups = validatePack(raw).issues.filter((i) => i.code === 'pack.duplicateId')
    expect(dups.map((d) => d.params?.id).sort()).toEqual(['bio1', 'biology'])
    expect(dups.every((d) => d.severity === 'error')).toBe(true)
  })

  it('одинаковые id карт в разных категориях допустимы', () => {
    const raw = clone(minimalPack())
    raw.categories[1]!.cards[0]!.id = 'bio1'
    expect(validatePack(raw).issues).toEqual([])
  })

  it('ссылки условий на несуществующие категории и карты', () => {
    const raw = clone(minimalPack())
    raw.categories[1]!.cards[0]!.requires = {
      type: 'all',
      of: [
        { type: 'hasTag', category: 'nope', tag: 'x' },
        { type: 'hasCard', category: 'biology', card: 'bio999' },
      ],
    }
    const r = validatePack(raw)
    expect(find(r.issues, 'pack.unknownCategory')).toMatchObject({
      path: ['categories', 1, 'cards', 0, 'requires', 'of', 0, 'category'],
      params: { id: 'nope' },
    })
    expect(find(r.issues, 'pack.unknownCard')).toMatchObject({ params: { category: 'biology', id: 'bio999' } })
  })

  it('условие ссылается на категорию, которая раздаётся позже → предупреждение', () => {
    const raw = clone(minimalPack())
    raw.categories[0]!.cards[0]!.requires = { type: 'hasTag', category: 'profession', tag: 'medic' }
    const i = find(validatePack(raw).issues, 'pack.requiresLaterCategory')
    expect(i).toMatchObject({ severity: 'warning', params: { id: 'profession' } })
    expect(validatePack(raw).pack).toBeDefined() // предупреждение не блокирует
  })

  it('слишком глубокая вложенность условий → pack.conditionTooDeep', () => {
    const raw = clone(minimalPack())
    let c: unknown = { type: 'playerCount', min: 4 }
    for (let i = 0; i < 20; i++) c = { type: 'not', of: c }
    ;(raw.categories[0]!.cards[0] as unknown as Record<string, unknown>).requires = c
    expect(find(validatePack(raw).issues, 'pack.conditionTooDeep')).toMatchObject({ severity: 'error', params: { max: 16 } })
  })

  it('min больше max → pack.minGreaterThanMax', () => {
    const raw = clone(minimalPack())
    raw.categories[0]!.cards[0]!.requires = { type: 'playerCount', min: 10, max: 6 }
    expect(codes(validatePack(raw).issues)).toContain('pack.minGreaterThanMax')
  })

  it('нет перевода на язык пака → предупреждение pack.missingTranslation', () => {
    const raw = clone(minimalPack())
    delete (raw.categories[0]!.cards[2]!.text as Record<string, string>).en
    const i = find(validatePack(raw).issues, 'pack.missingTranslation')
    expect(i).toMatchObject({ severity: 'warning', params: { lang: 'en' }, where: { category: 'biology', card: 'bio3' } })
  })

  it('текст на языке, которого нет в списке языков пака → pack.undeclaredLanguage', () => {
    const raw = clone(minimalPack())
    raw.categories[0]!.cards[0]!.text.de = 'Biologie'
    expect(find(validatePack(raw).issues, 'pack.undeclaredLanguage')).toMatchObject({ severity: 'warning', params: { lang: 'de' } })
  })

  it('повторяющийся язык → pack.duplicateLanguage', () => {
    const raw = clone(minimalPack())
    raw.languages = ['ru', 'en', 'ru']
    expect(codes(validatePack(raw).issues)).toContain('pack.duplicateLanguage')
  })

  it('пустая категория → ошибка pack.emptyCategory', () => {
    const raw = clone(minimalPack())
    raw.categories[0]!.cards = []
    expect(find(validatePack(raw).issues, 'pack.emptyCategory')).toMatchObject({ severity: 'error', params: { id: 'biology' } })
  })

  it('карт меньше, чем нужно на 16 игроков → предупреждение pack.notEnoughCards', () => {
    const raw = clone(minimalPack())
    raw.categories[0]!.cards = raw.categories[0]!.cards.slice(0, 8)
    raw.categories[1]!.perPlayer = 2 // нужно 32, есть 16
    const r = validatePack(raw)
    const warns = r.issues.filter((i) => i.code === 'pack.notEnoughCards')
    expect(warns.map((w) => w.params)).toEqual([
      { id: 'biology', have: 8, need: 16 },
      { id: 'profession', have: 16, need: 32 },
    ])
    expect(r.pack).toBeDefined()
  })

  it('повторяющийся тег у карты → предупреждение pack.duplicateTag', () => {
    const raw = clone(minimalPack())
    raw.categories[0]!.cards[0]!.tags = ['male', 'male']
    expect(find(validatePack(raw).issues, 'pack.duplicateTag')).toMatchObject({ severity: 'warning' })
  })
})

describe('validatePack — позиции в исходном файле', () => {
  it('берёт строку и столбец ближайшего элемента из sourceMap', () => {
    const raw = clone(minimalPack())
    ;(raw.categories[1]!.cards[4] as unknown as Record<string, unknown>).weight = 'много'
    const sourceMap = new Map([
      ['categories[1]', { line: 10, column: 3 }],
      ['categories[1].cards[4]', { line: 42, column: 5 }],
    ])
    const i = find(validatePack(raw, { sourceMap }).issues, 'schema.invalidType')
    expect(i).toMatchObject({ line: 42, column: 5 })
  })
})

describe('validatePack — условие не объект', () => {
  it('requires: строка вместо объекта → понятная ошибка', () => {
    const raw = clone(minimalPack())
    ;(raw.categories[1]!.cards[0] as unknown as Record<string, unknown>).requires = 'hasTag'
    const r = validatePack(raw)
    expect(r.pack).toBeUndefined()
    expect(r.issues[0]?.path).toEqual(['categories', 1, 'cards', 0, 'requires'])
  })
  it('условие без type → schema.required', () => {
    const raw = clone(minimalPack())
    ;(raw.categories[1]!.cards[0] as unknown as Record<string, unknown>).requires = { tag: 'x' }
    expect(validatePack(raw).issues[0]).toMatchObject({ code: 'schema.required', params: { field: 'type' } })
  })
})

describe('validatePack — катастрофы и бункер', () => {
  const withWorld = () => {
    const p = clone(minimalPack())
    p.catastrophes = [
      { id: 'flood', title: { ru: 'Потоп', en: 'Flood' }, text: { ru: 'Вода везде', en: 'Water everywhere' }, tags: ['water'], weight: 1 },
      { id: 'virus', title: { ru: 'Вирус', en: 'Virus' }, text: { ru: 'Эпидемия', en: 'Epidemic' }, tags: [], weight: 2 },
    ]
    p.bunker = {
      area: { min: 40, max: 120 },
      stay: { min: 6, max: 36 },
      supplies: { min: 3, max: 12 },
      cards: Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, text: { ru: `Бункер ${i}`, en: `Bunker ${i}` }, tags: [], weight: 1 })),
    }
    return p
  }

  it('принимает пак с катастрофами и бункером; значения по умолчанию подставляются', () => {
    const raw = withWorld() as unknown as { catastrophes: Record<string, unknown>[] }
    delete raw.catastrophes[0]!.tags
    delete raw.catastrophes[0]!.weight
    const r = validatePack(raw)
    expect(r.issues).toEqual([])
    expect(r.pack!.catastrophes![0]).toMatchObject({ tags: [], weight: 1 })
    expect(r.pack!.bunker!.cards).toHaveLength(6)
  })

  it('пак без катастроф и бункера тоже корректен', () => {
    expect(validatePack(minimalPack()).issues).toEqual([])
  })

  it('повторы id, неверные диапазоны, нехватка карт бункера', () => {
    const p = withWorld()
    p.catastrophes![1]!.id = 'flood'
    p.bunker!.cards[1]!.id = 'b0'
    p.bunker!.stay = { min: 40, max: 10 }
    p.bunker!.cards = p.bunker!.cards.slice(0, 3)
    const r = validatePack(p)
    expect(r.issues.filter((i) => i.code === 'pack.duplicateId').map((i) => i.params)).toEqual([
      { id: 'flood', kind: 'catastrophe' },
      { id: 'b0', kind: 'bunkerCard' },
    ])
    expect(find(r.issues, 'pack.minGreaterThanMax')).toMatchObject({ path: ['bunker', 'stay'], params: { min: 40, max: 10 } })
    expect(find(r.issues, 'pack.notEnoughBunkerCards')).toMatchObject({ severity: 'warning', params: { have: 3, need: 5 } })
  })

  it('место ошибки указывает катастрофу или карту бункера', () => {
    const p = withWorld()
    delete (p.catastrophes![1]!.text as Record<string, string>).en
    delete (p.bunker!.cards[2]!.text as Record<string, string>).en
    const r = validatePack(p)
    const miss = r.issues.filter((i) => i.code === 'pack.missingTranslation')
    expect(miss.map((i) => i.where)).toEqual([{ catastrophe: 'virus' }, { category: 'bunker', card: 'b2' }])
  })

  it('пустой список катастроф — ошибка', () => {
    const p = withWorld()
    p.catastrophes = []
    expect(codes(validatePack(p).issues)).toContain('schema.tooFewItems')
  })
})

describe('validatePack — карты действий, угрозы, финал', () => {
  const lt = (s: string) => ({ ru: s, en: s })
  const withActions = () => {
    const p = clone(minimalPack())
    p.actionCards = [
      { id: 'swap', title: lt('Обмен'), text: lt('Поменяйтесь профессией'), phases: ['turns'], target: 'chosen', effects: [{ type: 'swapCategory', category: 'profession' }], weight: 1 },
      { id: 'shield', title: lt('Щит'), text: lt('Иммунитет'), phases: ['voting'], target: 'self', effects: [{ type: 'immunity' }], weight: 1 },
    ]
    p.threats = [{ id: 'cold', title: lt('Холод'), text: lt('Зима'), counter: { type: 'hasTag', tag: 'warm' }, weight: 1 }]
    p.finale = { bunkerSurvived: lt('Выжили'), bunkerDied: lt('Погибли'), outsideSurvived: lt('Снаружи выжили'), outsideDied: lt('Снаружи погибли') }
    return p
  }

  it('корректный пак; значения по умолчанию', () => {
    const raw = withActions() as unknown as { actionCards: Record<string, unknown>[] }
    delete raw.actionCards[0]!.phases
    delete raw.actionCards[0]!.weight
    const r = validatePack(raw)
    expect(r.issues).toEqual([])
    expect(r.pack!.actionCards![0]).toMatchObject({ phases: ['any'], weight: 1 })
  })

  it('неизвестный эффект → schema.unknownEffectType', () => {
    const p = withActions() as unknown as { actionCards: { effects: unknown[] }[] }
    p.actionCards[0]!.effects = [{ type: 'teleport' }]
    expect(find(validatePack(p).issues, 'schema.unknownEffectType')).toMatchObject({ params: { value: 'teleport' } })
  })

  it('эффекту нужна цель / обмен только с выбранным или случайным', () => {
    const p = withActions()
    p.actionCards![0]!.target = 'none'
    p.actionCards![1]!.effects = [{ type: 'stealCard', category: 'profession' }]
    p.actionCards![1]!.target = 'self'
    const r = validatePack(p)
    expect(find(r.issues, 'pack.effectNeedsTarget')).toMatchObject({ params: { effect: 'swapCategory' } })
    expect(find(r.issues, 'pack.effectBadTarget')).toMatchObject({ params: { effect: 'stealCard', target: 'self' } })
  })

  it('ссылки эффектов и условий угроз на категории проверяются', () => {
    const p = withActions()
    p.actionCards![0]!.effects = [{ type: 'revealCategory', category: 'nope' }]
    p.threats![0]!.counter = { type: 'hasCard', category: 'biology', card: 'missing' }
    const r = validatePack(p)
    expect(find(r.issues, 'pack.unknownCategory')).toMatchObject({ params: { id: 'nope' } })
    expect(find(r.issues, 'pack.unknownCard')).toMatchObject({ params: { id: 'missing' } })
  })

  it('повторы id карт действий и угроз', () => {
    const p = withActions()
    p.actionCards![1]!.id = 'swap'
    p.threats!.push({ ...p.threats![0]! })
    const kinds = validatePack(p).issues.filter((i) => i.code === 'pack.duplicateId').map((i) => i.params?.kind)
    expect(kinds.sort()).toEqual(['actionCard', 'threat'])
  })
})

describe('validatePack — события', () => {
  const lt = (x: string) => ({ ru: x, en: x })
  const withEvent = () => {
    const p = clone(minimalPack())
    p.events = [
      {
        id: 'fire', title: lt('Пожар'), text: lt('Кто тушит?'), rounds: [2], participant: 'vote',
        check: { type: 'hasTag', tag: 'rescue' },
        onSuccess: [{ type: 'immunity' }], onFail: [{ type: 'revealCategory', category: 'biology' }],
        successText: lt('Потушил'), failText: lt('Обжёгся'), weight: 1,
      },
    ]
    return p
  }
  it('корректное событие; значения по умолчанию', () => {
    const raw = withEvent() as unknown as { events: Record<string, unknown>[] }
    delete raw.events[0]!.participant
    delete raw.events[0]!.weight
    const r = validatePack(raw)
    expect(r.issues).toEqual([])
    expect(r.pack!.events![0]).toMatchObject({ participant: 'random', weight: 1 })
  })
  it('обмен и кража в событии недопустимы; ссылки проверяются', () => {
    const p = withEvent()
    p.events![0]!.onSuccess = [{ type: 'swapCategory', category: 'biology' }]
    p.events![0]!.onFail = [{ type: 'revealCategory', category: 'nope' }]
    const r = validatePack(p)
    expect(find(r.issues, 'pack.effectNotForEvents')).toMatchObject({ params: { effect: 'swapCategory' } })
    expect(find(r.issues, 'pack.unknownCategory')).toMatchObject({ params: { id: 'nope' } })
  })
})

describe('validatePack — диапазоны в тексте', () => {
  it('диапазоны должны совпадать во всех языках; min ≤ max', () => {
    const p = clone(minimalPack())
    p.categories[0]!.cards[0]!.text = { ru: 'Мужчина, {18-90|год|года|лет}', en: 'Man, {18-80}' }
    p.categories[0]!.cards[1]!.text = { ru: 'Рост {200-150} см', en: 'Height {200-150} cm' }
    const r = validatePack(p)
    expect(find(r.issues, 'pack.rangeMismatch')).toMatchObject({ path: ['categories', 0, 'cards', 0, 'text'] })
    expect(find(r.issues, 'pack.badRange')).toMatchObject({ params: { min: 200, max: 150 } })
  })
  it('карт-шаблонов может быть меньше, чем нужно игрокам — нет предупреждения о нехватке', () => {
    const p = clone(minimalPack())
    p.categories[0]!.cards = [{ id: 'man', text: { ru: 'Мужчина, {18-90}', en: 'Man, {18-90}' }, tags: [], weight: 1 }]
    expect(validatePack(p).issues.filter((i) => i.code === 'pack.notEnoughCards' && i.path[1] === 0)).toEqual([])
  })
})
