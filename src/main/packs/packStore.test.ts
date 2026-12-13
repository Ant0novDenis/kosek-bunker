import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { ourFiles } from '../testFiles'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { writePackArchive, type PackBundle } from '@core/pack/archive'
import { clone, minimalPack } from '@core/pack/fixtures'
import { exportPackXml } from '@core/pack/xml/exportXml'
import { importPackXml } from '@core/pack/xml/importXml'
import { createLogger } from '@shared/log/logger'
import { createPackStore, type PackStore } from './packStore'

let dir: string
let logLines: string[]
const log = () =>
  createLogger({ sink: { write: (l) => void logLines.push(l) }, module: 'test', minLevel: 'debug' })

const standard = (): PackBundle => {
  const p = clone(minimalPack())
  p.id = 'standard'
  p.name = { ru: 'Стандартный', en: 'Standard' }
  return { pack: p, images: new Map() }
}
const userPack = (id = 'mine', nameRu = 'Мой') => {
  const p = clone(minimalPack())
  p.id = id
  p.name = { ru: nameRu, en: 'Mine' }
  return p
}
const xmlBytes = (id = 'mine', nameRu = 'Мой') =>
  new TextEncoder().encode(exportPackXml(userPack(id, nameRu)))

function open(): PackStore {
  return createPackStore({ dir, builtIns: [standard()], log: log() })
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kb-packs-'))
  logLines = []
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('PackStore', () => {
  it('без пользовательских паков показывает только встроенный', () => {
    const l = open().list()
    expect(l.packs.map((p) => [p.id, p.builtIn])).toEqual([['standard', true]])
    expect(l.packs[0]).toMatchObject({ categoryCount: 2, cardCount: 32, warningCount: 0 })
    expect(l.broken).toEqual([])
  })

  it('импорт XML сохраняет .bunkerpack и показывает пак в списке', () => {
    const s = open()
    const r = s.importFile('mine.xml', xmlBytes())
    expect(r).toMatchObject({ ok: true, replaced: false, summary: { id: 'mine', builtIn: false } })
    expect(ourFiles(dir)).toEqual(['mine.bunkerpack'])
    expect(s.list().packs.map((p) => p.id)).toEqual(['standard', 'mine'])
    // переживает перезапуск
    expect(open().get('mine')?.pack.name.ru).toBe('Мой')
  })

  it('пак с ошибками не сохраняется, ошибки возвращаются', () => {
    const s = open()
    const r = s.importFile('bad.xml', new TextEncoder().encode('<pack id="x"><oops/></pack>'))
    expect(r.ok).toBe(false)
    if (!r.ok && r.reason === 'invalid') expect(r.issues.length).toBeGreaterThan(0)
    expect(ourFiles(dir)).toEqual([])
  })

  it('пак с тем же id: без replace — отказ «exists», с replace — замена', () => {
    const s = open()
    s.importFile('a.xml', xmlBytes('mine', 'Первый'))
    expect(s.importFile('b.xml', xmlBytes('mine', 'Второй'))).toMatchObject({
      ok: false,
      reason: 'exists',
      id: 'mine',
    })
    expect(s.get('mine')?.pack.name.ru).toBe('Первый')
    expect(s.importFile('b.xml', xmlBytes('mine', 'Второй'), { replace: true })).toMatchObject({
      ok: true,
      replaced: true,
    })
    expect(s.get('mine')?.pack.name.ru).toBe('Второй')
  })

  it('встроенный пак нельзя заменить импортом', () => {
    expect(open().importFile('s.xml', xmlBytes('standard'), { replace: true })).toEqual({
      ok: false,
      reason: 'builtIn',
      id: 'standard',
    })
  })

  it('копия получает новый id и пометку «(копия)» в названии', () => {
    const s = open()
    const id1 = s.duplicate('standard')
    const id2 = s.duplicate('standard')
    expect([id1, id2]).toEqual(['standard-copy', 'standard-copy-2'])
    expect(s.get(id1)?.pack.name).toEqual({ ru: 'Стандартный (копия)', en: 'Standard (copy)' })
    expect(s.list().packs.find((p) => p.id === id1)?.builtIn).toBe(false)
  })

  it('удаление пользовательского пака; встроенный удалить нельзя', () => {
    const s = open()
    s.importFile('a.xml', xmlBytes())
    s.remove('mine')
    expect(ourFiles(dir)).toEqual([])
    expect(s.get('mine')).toBeUndefined()
    expect(() => s.remove('standard')).toThrow(/built-in/)
    expect(() => s.remove('nope')).toThrow(/not found/)
  })

  it('битый файл в папке не роняет список, его можно удалить', () => {
    writeFileSync(join(dir, 'broken.bunkerpack'), 'мусор')
    writeFileSync(join(dir, 'notes.txt'), 'игнорируется')
    const s = open()
    const l = s.list()
    expect(l.packs.map((p) => p.id)).toEqual(['standard'])
    expect(l.broken).toEqual([expect.objectContaining({ file: 'broken.bunkerpack' })])
    expect(logLines.some((line) => line.includes('broken.bunkerpack') && line.includes('"warn"'))).toBe(true)
    s.removeBroken('broken.bunkerpack')
    expect(ourFiles(dir)).toEqual(['notes.txt'])
    expect(() => s.removeBroken('../../etc/passwd')).toThrow()
  })

  it('пак в файле, чьё имя не совпадает с id, всё равно читается по id из pack.json', () => {
    writeFileSync(
      join(dir, 'renamed.bunkerpack'),
      writePackArchive({ pack: userPack('mine'), images: new Map() }),
    )
    expect(open().get('mine')).toBeDefined()
  })

  it('экспорт в XML и архив', () => {
    const s = open()
    const xml = s.exportXml('standard')
    expect(importPackXml(xml).pack?.id).toBe('standard')
    expect(s.exportArchive('standard').slice(0, 2)).toEqual(new Uint8Array([0x50, 0x4b]))
    expect(() => s.exportXml('nope')).toThrow(/not found/)
  })

  it('запись атомарна: временных файлов после импорта не остаётся', () => {
    const s = open()
    s.importFile('a.xml', xmlBytes())
    s.importFile('a.xml', xmlBytes(), { replace: true })
    expect(ourFiles(dir)).toEqual(['mine.bunkerpack'])
  })
})

describe('PackStore.savePack (редактор)', () => {
  it('сохраняет новый пак и перезаписывает существующий; переименование id удаляет старый файл', () => {
    const s = open()
    expect(s.savePack(userPack('ed', 'Черновик'))).toMatchObject({ ok: true })
    expect(ourFiles(dir)).toEqual(['ed.bunkerpack'])
    expect(s.savePack({ ...userPack('ed', 'Новое имя') })).toMatchObject({ ok: true })
    expect(open().get('ed')?.pack.name.ru).toBe('Новое имя')
    expect(s.savePack(userPack('ed2', 'Другой id'), 'ed')).toMatchObject({ ok: true })
    expect(ourFiles(dir)).toEqual(['ed2.bunkerpack'])
    expect(s.get('ed')).toBeUndefined()
  })

  it('пак с ошибками не сохраняется; встроенный id занять нельзя; чужой id — конфликт', () => {
    const s = open()
    const bad = userPack('bad')
    bad.categories[0]!.cards = []
    expect(s.savePack(bad)).toMatchObject({ ok: false, reason: 'invalid' })
    expect(s.savePack(userPack('taken2'), 'standard')).toMatchObject({ ok: false, reason: 'builtIn' }) // встроенный не переименовать
    s.savePack(userPack('taken'))
    expect(s.savePack(userPack('taken'), 'other')).toMatchObject({ ok: false, reason: 'exists' })
  })

  it('встроенный пак можно изменить: правка хранится у пользователя, переживает перезапуск, откатывается', () => {
    const s = open()
    const edited = userPack('standard', 'Мой стандартный')
    expect(s.savePack(edited, 'standard')).toMatchObject({ ok: true })
    expect(ourFiles(dir)).toEqual(['standard.bunkerpack'])
    const again = open()
    expect(again.get('standard')!.pack.name.ru).toBe('Мой стандартный')
    expect(again.list().packs.filter((p) => p.id === 'standard')).toEqual([expect.objectContaining({ builtIn: true, modified: true })])
    expect(again.list().broken).toEqual([])
    again.remove('standard') // «Вернуть исходный»
    expect(again.get('standard')!.pack.name.ru).toBe('Стандартный')
    expect(again.list().packs.find((p) => p.id === 'standard')!.modified).toBeUndefined()
    expect(ourFiles(dir)).toEqual([])
    expect(() => again.remove('standard')).toThrow() // исходный не удаляется
  })
})
