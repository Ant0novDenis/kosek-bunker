import { describe, expect, it } from 'vitest'
import { clone, minimalPack } from '../fixtures'
import type { PackIssue } from '../issues'
import type { Pack } from '../types'
import { exportPackXml } from './exportXml'
import { importPackXml } from './importXml'

const errors = (issues: PackIssue[]) => issues.filter((i) => i.severity === 'error')
const find = (issues: PackIssue[], code: string) => issues.find((i) => i.code === code)

const SAMPLE = `<?xml version="1.0" encoding="UTF-8"?>
<pack format="1" id="my-pack" version="1.0.0" languages="ru en" author="Kosek">
  <name lang="ru">Мой пак</name>
  <name lang="en">My pack</name>
  <description lang="ru">Пак для
     проверки</description>
  <description lang="en">Test pack</description>
  <category id="biology">
    <name lang="ru">Биология</name>
    <name lang="en">Biology</name>
    <card id="f28" tags="female adult">
      <text lang="ru">Женщина, 28 лет</text>
      <text lang="en">Woman, 28</text>
    </card>
    <card id="m65" tags="male elderly" weight="0.5" image="m65.png">
      <text lang="ru">Мужчина, 65 лет</text>
      <text lang="en">Man, 65</text>
    </card>
  </category>
  <category id="health" firstRound="true" perPlayer="2">
    <name lang="ru">Здоровье</name>
    <name lang="en">Health</name>
    <card id="pregnant">
      <text lang="ru">Беременность</text>
      <text lang="en">Pregnant</text>
      <requires>
        <all>
          <hasTag category="biology" tag="female" />
          <not><hasCard category="biology" card="m65" /></not>
          <any>
            <playerCount min="6" />
            <aliveCount max="10" />
            <chance p="0.25" />
            <bunkerHasTag tag="clinic" />
          </any>
        </all>
      </requires>
    </card>
    <!-- комментарий -->
    <card id="healthy">Полностью здоров</card>
  </category>
</pack>`

describe('importPackXml — корректный файл', () => {
  it('разбирает все элементы и атрибуты', () => {
    const r = importPackXml(SAMPLE)
    expect(errors(r.issues)).toEqual([])
    const p = r.pack!
    expect(p).toMatchObject({
      formatVersion: 1,
      id: 'my-pack',
      version: '1.0.0',
      languages: ['ru', 'en'],
      author: 'Kosek',
      name: { ru: 'Мой пак', en: 'My pack' },
      description: { ru: 'Пак для проверки', en: 'Test pack' },
    })
    expect(p.categories[0]).toMatchObject({ id: 'biology', firstRound: false, perPlayer: 1 })
    expect(p.categories[0]!.cards[1]).toEqual({
      id: 'm65',
      text: { ru: 'Мужчина, 65 лет', en: 'Man, 65' },
      tags: ['male', 'elderly'],
      weight: 0.5,
      image: 'm65.png',
    })
    expect(p.categories[1]).toMatchObject({ id: 'health', firstRound: true, perPlayer: 2 })
    expect(p.categories[1]!.cards[0]!.requires).toEqual({
      type: 'all',
      of: [
        { type: 'hasTag', category: 'biology', tag: 'female' },
        { type: 'not', of: { type: 'hasCard', category: 'biology', card: 'm65' } },
        {
          type: 'any',
          of: [
            { type: 'playerCount', min: 6 },
            { type: 'aliveCount', max: 10 },
            { type: 'chance', p: 0.25 },
            { type: 'bunkerHasTag', tag: 'clinic' },
          ],
        },
      ],
    })
  })

  it('короткая запись карты и текст без lang — основной язык', () => {
    const p = importPackXml(SAMPLE).pack!
    expect(p.categories[1]!.cards[1]).toMatchObject({ id: 'healthy', text: { ru: 'Полностью здоров' } })
  })

  it('предупреждения не мешают импорту (мало карт, нет перевода)', () => {
    const r = importPackXml(SAMPLE)
    expect(r.pack).toBeDefined()
    expect(find(r.issues, 'pack.notEnoughCards')).toMatchObject({ severity: 'warning' })
    expect(find(r.issues, 'pack.missingTranslation')).toMatchObject({ where: { category: 'health', card: 'healthy' } })
  })

  it('format можно не указывать; xmlns допустим', () => {
    const xml = SAMPLE.replace('format="1" ', 'xmlns="urn:kosek-bunker:pack" ')
    expect(errors(importPackXml(xml).issues)).toEqual([])
  })
})

describe('importPackXml — битые файлы', () => {
  it('незакрытый тег → xml.malformed со строкой', () => {
    const r = importPackXml('<pack id="x">\n  <name>Тест\n</pack>')
    expect(r.pack).toBeUndefined()
    const i = find(r.issues, 'xml.malformed')!
    expect(i.line).toBeGreaterThanOrEqual(2)
    expect(String(i.params?.reason)).not.toBe('')
  })

  it('пустая строка и мусор → xml.malformed', () => {
    expect(find(importPackXml('').issues, 'xml.malformed')).toBeDefined()
    expect(find(importPackXml('просто текст').issues, 'xml.malformed')).toBeDefined()
    expect(find(importPackXml('{"id": "json"}').issues, 'xml.malformed')).toBeDefined()
  })

  it('DOCTYPE запрещён (XXE и «миллиард смешков»)', () => {
    const bomb = `<?xml version="1.0"?>
<!DOCTYPE lolz [<!ENTITY lol "lol"><!ENTITY lol2 "&lol;&lol;&lol;&lol;">]>
<pack id="x" version="1" languages="ru"><name>&lol2;</name></pack>`
    const r = importPackXml(bomb)
    expect(r.pack).toBeUndefined()
    expect(r.issues).toEqual([expect.objectContaining({ code: 'xml.doctypeForbidden', line: 2 })])
    const xxe = `<!DOCTYPE p [<!ENTITY x SYSTEM "file:///C:/Windows/win.ini">]><pack>&x;</pack>`
    expect(importPackXml(xxe).issues[0]?.code).toBe('xml.doctypeForbidden')
  })

  it('чужой корневой элемент → xml.wrongRoot', () => {
    expect(importPackXml('<html><body/></html>').issues[0]).toMatchObject({ code: 'xml.wrongRoot', params: { name: 'html' } })
  })

  it('слишком глубокая вложенность → xml.tooDeep', () => {
    const deep = '<pack>' + '<all>'.repeat(200) + '</all>'.repeat(200) + '</pack>'
    expect(find(importPackXml(deep).issues, 'xml.tooDeep')).toBeDefined()
  })

  it('слишком большой файл → file.tooLarge', () => {
    const big = '<pack>' + ' '.repeat(21 * 1024 * 1024) + '</pack>'
    expect(importPackXml(big).issues[0]).toMatchObject({ code: 'file.tooLarge' })
  })
})

describe('importPackXml — ошибки с номером строки', () => {
  const lineOf = (xml: string, needle: string) => xml.split('\n').findIndex((l) => l.includes(needle)) + 1

  it('опечатка в имени элемента → xml.unknownElement', () => {
    const xml = SAMPLE.replace('<card id="healthy">Полностью здоров</card>', '<cardd id="healthy">Полностью здоров</cardd>')
    const i = find(importPackXml(xml).issues, 'xml.unknownElement')!
    expect(i).toMatchObject({ severity: 'error', params: { name: 'cardd', parent: 'category' } })
    expect(i.line).toBe(lineOf(xml, '<cardd'))
    expect(i.column).toBe(5)
  })

  it('неизвестный атрибут → xml.unknownAttribute', () => {
    const xml = SAMPLE.replace('<card id="f28" tags', '<card id="f28" colour="red" tags')
    expect(find(importPackXml(xml).issues, 'xml.unknownAttribute')).toMatchObject({
      params: { name: 'colour', element: 'card' },
      line: lineOf(xml, 'colour'),
    })
  })

  it('не число в weight → schema.invalidType на строке карты', () => {
    const xml = SAMPLE.replace('weight="0.5"', 'weight="много"')
    const r = importPackXml(xml)
    expect(r.pack).toBeUndefined()
    expect(find(r.issues, 'schema.invalidType')).toMatchObject({
      params: { expected: 'number', value: 'много' },
      line: lineOf(xml, 'weight="много"'),
      where: { category: 'biology', card: 'm65' },
    })
  })

  it('нет обязательного атрибута → schema.required на строке элемента', () => {
    const xml = SAMPLE.replace('<card id="f28" tags="female adult">', '<card tags="female adult">')
    expect(find(importPackXml(xml).issues, 'schema.required')).toMatchObject({
      params: { field: 'id' },
      line: lineOf(xml, '<card tags="female adult">'),
    })
  })

  it('ссылка на несуществующую категорию → pack.unknownCategory на строке условия', () => {
    const xml = SAMPLE.replace('<hasTag category="biology"', '<hasTag category="nope"')
    expect(find(importPackXml(xml).issues, 'pack.unknownCategory')).toMatchObject({
      params: { id: 'nope' },
      line: lineOf(xml, 'category="nope"'),
    })
  })

  it('повтор перевода → xml.duplicateTranslation', () => {
    const xml = SAMPLE.replace('<text lang="en">Woman, 28</text>', '<text lang="ru">Ещё раз</text>')
    expect(find(importPackXml(xml).issues, 'xml.duplicateTranslation')).toMatchObject({ params: { lang: 'ru' } })
  })

  it('в <requires> не одно условие → xml.expectedOneCondition', () => {
    const xml = SAMPLE.replace('<requires>', '<requires><chance p="1"/>')
    expect(find(importPackXml(xml).issues, 'xml.expectedOneCondition')).toMatchObject({ params: { element: 'requires' } })
  })

  it('текст там, где его не ждут → xml.unexpectedText', () => {
    const xml = SAMPLE.replace('<category id="biology">', '<category id="biology">лишний текст')
    expect(find(importPackXml(xml).issues, 'xml.unexpectedText')).toMatchObject({ params: { element: 'category' } })
  })

  it('повтор id карты указывает строку второй карты', () => {
    const xml = SAMPLE.replace('<card id="m65"', '<card id="f28"')
    expect(find(importPackXml(xml).issues, 'pack.duplicateId')).toMatchObject({ line: lineOf(xml, '<card id="f28" tags="male') })
  })
})

describe('exportPackXml', () => {
  const rich = (): Pack => {
    const p = clone(minimalPack())
    p.author = 'Kosek & Co <dev>'
    p.description = { ru: 'Кавычки "двойные" и \'одинарные\'', en: 'a < b > c & d' }
    p.categories[1]!.perPlayer = 2
    p.categories[1]!.cards[0] = {
      ...p.categories[1]!.cards[0]!,
      tags: ['medic', 'врач'],
      weight: 2.5,
      image: 'doc.png',
      requires: {
        type: 'all',
        of: [
          { type: 'hasTag', tag: 'adult' },
          { type: 'not', of: { type: 'hasCard', category: 'biology', card: 'bio1' } },
          { type: 'playerCount', min: 4, max: 12 },
          { type: 'chance', p: 0.5 },
        ],
      },
    }
    return p
  }

  it('круговой тест: импорт(экспорт(пак)) = пак', () => {
    const p = rich()
    const r = importPackXml(exportPackXml(p))
    expect(errors(r.issues)).toEqual([])
    expect(r.pack).toEqual(p)
  })

  it('экспорт стабилен: экспорт(импорт(экспорт)) = экспорт', () => {
    const xml = exportPackXml(rich())
    expect(exportPackXml(importPackXml(xml).pack!)).toBe(xml)
  })

  it('опускает значения по умолчанию и экранирует спецсимволы', () => {
    const xml = exportPackXml(rich())
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<pack format="1"')).toBe(true)
    expect(xml).not.toContain('weight="1"')
    expect(xml).not.toContain('firstRound="false"')
    expect(xml).toContain('author="Kosek &amp; Co &lt;dev&gt;"')
    expect(xml).toContain('a &lt; b &gt; c &amp; d')
  })
})

describe('XML — катастрофы и бункер', () => {
  const WORLD = SAMPLE.replace(
    '  <category id="biology">',
    `  <catastrophe id="flood" tags="water cold" weight="2">
    <title lang="ru">Потоп</title>
    <title lang="en">Flood</title>
    <text lang="ru">Вода поднялась</text>
    <text lang="en">The water rose</text>
  </catastrophe>
  <bunker area="40-120" stay="12" supplies="3-9">
    <card id="garden" tags="food">
      <text lang="ru">Теплица</text>
      <text lang="en">Greenhouse</text>
    </card>
  </bunker>
  <category id="biology">`,
  )

  it('разбирает катастрофы и бункер с диапазонами', () => {
    const r = importPackXml(WORLD)
    expect(errors(r.issues)).toEqual([])
    expect(r.pack!.catastrophes).toEqual([
      { id: 'flood', title: { ru: 'Потоп', en: 'Flood' }, text: { ru: 'Вода поднялась', en: 'The water rose' }, tags: ['water', 'cold'], weight: 2 },
    ])
    expect(r.pack!.bunker).toEqual({
      area: { min: 40, max: 120 },
      stay: { min: 12, max: 12 },
      supplies: { min: 3, max: 9 },
      cards: [{ id: 'garden', text: { ru: 'Теплица', en: 'Greenhouse' }, tags: ['food'], weight: 1 }],
    })
  })

  it('неверный диапазон → понятная ошибка на строке бункера', () => {
    const xml = WORLD.replace('area="40-120"', 'area="много"')
    const lineNo = xml.split('\n').findIndex((l) => l.includes('area="много"')) + 1
    const i = importPackXml(xml).issues.find((x) => x.path.join('.').startsWith('bunker.area'))
    expect(i?.line).toBe(lineNo)
  })

  it('круговой тест с катастрофами и бункером', () => {
    const p = importPackXml(WORLD).pack!
    expect(importPackXml(exportPackXml(p)).pack).toEqual(p)
  })
})

describe('XML — карты действий, угрозы, финал', () => {
  const XML = SAMPLE.replace(
    '  <category id="biology">',
    `  <actionCard id="swap" target="chosen" phases="turns discussion">
    <title lang="ru">Обмен</title>
    <text lang="ru">Поменяйтесь профессией</text>
    <effects>
      <swapCategory category="biology" />
      <changeSeats delta="-1" />
      <rerollCategory category="biology" tag="female" />
      <immunity />
    </effects>
  </actionCard>
  <threat id="cold" weight="2">
    <title lang="ru">Холод</title>
    <text lang="ru">Зима</text>
    <counter><bunkerHasTag tag="warm" /></counter>
  </threat>
  <finale>
    <bunkerSurvived lang="ru">Выжили</bunkerSurvived>
    <bunkerDied lang="ru">Погибли</bunkerDied>
    <outsideSurvived lang="ru">Снаружи выжили</outsideSurvived>
    <outsideDied lang="ru">Снаружи погибли</outsideDied>
  </finale>
  <category id="biology">`,
  )

  it('разбирает карты действий с эффектами, угрозы и финал', () => {
    const r = importPackXml(XML)
    expect(errors(r.issues)).toEqual([])
    expect(r.pack!.actionCards![0]).toEqual({
      id: 'swap',
      title: { ru: 'Обмен' },
      text: { ru: 'Поменяйтесь профессией' },
      phases: ['turns', 'discussion'],
      target: 'chosen',
      weight: 1,
      effects: [
        { type: 'swapCategory', category: 'biology' },
        { type: 'changeSeats', delta: -1 },
        { type: 'rerollCategory', category: 'biology', tag: 'female' },
        { type: 'immunity' },
      ],
    })
    expect(r.pack!.threats![0]).toMatchObject({ id: 'cold', weight: 2, counter: { type: 'bunkerHasTag', tag: 'warm' } })
    expect(r.pack!.finale!.outsideDied).toEqual({ ru: 'Снаружи погибли' })
  })

  it('круговой тест', () => {
    const p = importPackXml(XML).pack!
    expect(importPackXml(exportPackXml(p)).pack).toEqual(p)
  })

  it('опечатка в эффекте → ошибка со строкой', () => {
    const xml = XML.replace('<immunity />', '<imunity />')
    const line = xml.split('\n').findIndex((l) => l.includes('<imunity')) + 1
    const i = importPackXml(xml).issues.find((x) => x.code === 'schema.unknownEffectType' || x.code === 'xml.unknownElement')
    expect(i?.line).toBe(line)
  })
})

describe('XML — события', () => {
  const XML = SAMPLE.replace('  <category id="biology">', `  <event id="fire" rounds="2 4" participant="volunteer" weight="2">
    <title lang="ru">Пожар</title>
    <text lang="ru">Кто пойдёт тушить?</text>
    <check><hasTag tag="female" /></check>
    <onSuccess><immunity /></onSuccess>
    <successText lang="ru">Потушил</successText>
    <onFail><revealCategory category="biology" /></onFail>
    <failText lang="ru">Обжёгся</failText>
  </event>
  <category id="biology">`)
  it('разбирает и экспортирует событие', () => {
    const r = importPackXml(XML)
    expect(errors(r.issues)).toEqual([])
    expect(r.pack!.events![0]).toEqual({
      id: 'fire', title: { ru: 'Пожар' }, text: { ru: 'Кто пойдёт тушить?' }, rounds: [2, 4], participant: 'volunteer', weight: 2,
      check: { type: 'hasTag', tag: 'female' }, onSuccess: [{ type: 'immunity' }], onFail: [{ type: 'revealCategory', category: 'biology' }],
      successText: { ru: 'Потушил' }, failText: { ru: 'Обжёгся' },
    })
    expect(importPackXml(exportPackXml(r.pack!)).pack).toEqual(r.pack)
  })
})

describe('XML — подводка катастрофы', () => {
  it('<intro> разбирается и экспортируется', () => {
    const XML = SAMPLE.replace('  <category id="biology">', `  <catastrophe id="flood">
    <title lang="ru">Потоп</title>
    <text lang="ru">Вода поднялась.</text>
    <intro lang="ru">Сирены выли всю ночь.</intro>
  </catastrophe>
  <category id="biology">`)
    const r = importPackXml(XML)
    expect(errors(r.issues)).toEqual([])
    expect(r.pack!.catastrophes![0]!.intro).toEqual({ ru: 'Сирены выли всю ночь.' })
    expect(importPackXml(exportPackXml(r.pack!)).pack).toEqual(r.pack)
  })
})
