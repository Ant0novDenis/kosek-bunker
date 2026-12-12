import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { readPackArchive, writePackArchive } from './archive'
import { clone, minimalPack } from './fixtures'
import { detectPackFileType, firstInvalidUtf8, importPackFile } from './importFile'
import type { PackIssue } from './issues'
import { exportPackXml } from './xml/exportXml'

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16])
const WEBP = new Uint8Array([...strToU8('RIFF'), 0, 0, 0, 0, ...strToU8('WEBP')])
const find = (issues: PackIssue[], code: string) => issues.find((i) => i.code === code)

function packWithImage() {
  const p = clone(minimalPack())
  p.categories[0]!.cards[0]!.image = 'bio1.png'
  return p
}

describe('writePackArchive / readPackArchive', () => {
  it('круговой тест: пак и картинки сохраняются без изменений', () => {
    const pack = packWithImage()
    const images = new Map([
      ['bio1.png', PNG],
      ['extra.jpg', JPEG],
      ['w.webp', WEBP],
    ])
    const r = readPackArchive(writePackArchive({ pack, images }))
    expect(r.issues).toEqual([])
    expect(r.bundle?.pack).toEqual(pack)
    expect([...r.bundle!.images.keys()].sort()).toEqual(['bio1.png', 'extra.jpg', 'w.webp'])
    expect(r.bundle!.images.get('bio1.png')).toEqual(PNG)
  })

  it('не zip → archive.invalid', () => {
    expect(readPackArchive(strToU8('это не архив')).issues[0]?.code).toBe('archive.invalid')
  })

  it('нет pack.json → archive.missingPackJson', () => {
    expect(readPackArchive(zipSync({ 'readme.txt': strToU8('hi') })).issues).toContainEqual(
      expect.objectContaining({ code: 'archive.missingPackJson', severity: 'error' }),
    )
  })

  it('битый JSON → archive.badJson с причиной', () => {
    const i = find(readPackArchive(zipSync({ 'pack.json': strToU8('{ "id": ') })).issues, 'archive.badJson')
    expect(i?.params?.reason).toBeTruthy()
  })

  it('ошибки пака из pack.json возвращаются как есть', () => {
    const p = clone(minimalPack()) as unknown as Record<string, unknown>
    delete p.name
    const r = readPackArchive(zipSync({ 'pack.json': strToU8(JSON.stringify(p)) }))
    expect(r.bundle).toBeUndefined()
    expect(find(r.issues, 'schema.required')).toMatchObject({ path: ['name'] })
  })

  it('картинка больше 2 МБ → archive.imageTooLarge', () => {
    const big = new Uint8Array(2 * 1024 * 1024 + 1)
    big.set(PNG)
    const r = readPackArchive(zipSync({ 'pack.json': strToU8(JSON.stringify(minimalPack())), 'images/big.png': big }))
    expect(find(r.issues, 'archive.imageTooLarge')).toMatchObject({ params: { file: 'big.png' } })
  })

  it('файл с расширением картинки, но не картинка → archive.imageBadType', () => {
    const r = readPackArchive(
      zipSync({ 'pack.json': strToU8(JSON.stringify(minimalPack())), 'images/evil.png': strToU8('<script>') }),
    )
    expect(find(r.issues, 'archive.imageBadType')).toMatchObject({ params: { file: 'evil.png' } })
  })

  it('посторонние файлы и пути с ../ игнорируются с предупреждением', () => {
    const r = readPackArchive(
      zipSync({
        'pack.json': strToU8(JSON.stringify(minimalPack())),
        'notes.txt': strToU8('x'),
        '../evil.png': PNG,
      }),
    )
    expect(r.bundle).toBeDefined()
    expect(r.issues.filter((i) => i.code === 'archive.unexpectedFile').map((i) => i.params?.file).sort()).toEqual([
      '../evil.png',
      'notes.txt',
    ])
  })

  it('ссылка на картинку, которой нет в архиве → предупреждение pack.missingImage', () => {
    const r = readPackArchive(zipSync({ 'pack.json': strToU8(JSON.stringify(packWithImage())) }))
    expect(find(r.issues, 'pack.missingImage')).toMatchObject({ severity: 'warning', params: { file: 'bio1.png' } })
  })

  it('zip-бомба (распакованный размер больше 20 МБ) → archive.tooLarge', () => {
    const zeros = new Uint8Array(21 * 1024 * 1024)
    const bomb = zipSync({ 'pack.json': zeros }, { level: 9 })
    expect(bomb.length).toBeLessThan(1024 * 1024)
    expect(readPackArchive(bomb).issues[0]?.code).toBe('archive.tooLarge')
  })

  it('сам файл больше 20 МБ → file.tooLarge', () => {
    expect(readPackArchive(new Uint8Array(20 * 1024 * 1024 + 1)).issues[0]?.code).toBe('file.tooLarge')
  })
})

describe('importPackFile', () => {
  const xml = exportPackXml(minimalPack())

  it('определяет тип по содержимому', () => {
    expect(detectPackFileType('a.xml', strToU8(xml))).toBe('xml')
    expect(detectPackFileType('a.txt', strToU8('﻿  ' + xml))).toBe('xml') // BOM и пробелы
    expect(detectPackFileType('a.bunkerpack', writePackArchive({ pack: minimalPack(), images: new Map() }))).toBe('archive')
    expect(detectPackFileType('a.xml', writePackArchive({ pack: minimalPack(), images: new Map() }))).toBe('archive')
    expect(detectPackFileType('a.png', PNG)).toBe('unknown')
  })

  it('импортирует XML (в том числе с BOM) и архив', () => {
    expect(importPackFile('p.xml', strToU8('﻿' + xml)).bundle?.pack.id).toBe('test')
    const arch = writePackArchive({ pack: minimalPack(), images: new Map() })
    expect(importPackFile('p.bunkerpack', arch).bundle?.pack.id).toBe('test')
  })

  it('XML не в UTF-8 → понятная ошибка, а не мусор', () => {
    const cp1251 = new Uint8Array([...strToU8('<pack id="x">'), 0xcf, 0xf0, 0xe8, ...strToU8('</pack>')])
    expect(importPackFile('p.xml', cp1251).issues[0]).toMatchObject({ code: 'xml.malformed' })
  })

  it('неизвестный тип → file.unknownType', () => {
    expect(importPackFile('photo.png', PNG).issues[0]).toMatchObject({ code: 'file.unknownType', params: { file: 'photo.png' } })
  })
})

describe('firstInvalidUtf8', () => {
  it('находит первый неверный байт', () => {
    expect(firstInvalidUtf8(strToU8('Привет, 世界 😀'))).toBe(-1)
    expect(firstInvalidUtf8(new Uint8Array([0x41, 0xff]))).toBe(1)
    expect(firstInvalidUtf8(new Uint8Array([0x41, 0xd0]))).toBe(1) // оборванная последовательность
    expect(firstInvalidUtf8(new Uint8Array([0xe4, 0xb8, 0x41]))).toBe(0)
    expect(firstInvalidUtf8(new Uint8Array([0xc0, 0x80]))).toBe(0) // избыточная запись
  })
})
