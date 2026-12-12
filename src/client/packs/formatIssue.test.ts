import { beforeAll, describe, expect, it } from 'vitest'
import { PACK_ISSUE_CODES, type PackIssue } from '@core/pack/issues'
import { i18n, initI18n } from '../i18n'
import { formatIssue } from './formatIssue'

beforeAll(async () => {
  await initI18n('ru')
})
const t = () => i18n.t.bind(i18n)

describe('formatIssue', () => {
  it('строка, столбец, место и путь', () => {
    const issue: PackIssue = {
      severity: 'error',
      code: 'schema.invalidType',
      path: ['categories', 0, 'cards', 1, 'weight'],
      params: { expected: 'number', received: 'string', value: 'много' },
      where: { category: 'biology', card: 'm65' },
      line: 16,
      column: 5,
    }
    expect(formatIssue(issue, t())).toEqual({
      severity: 'error',
      location: 'Строка 16, столбец 5',
      message: 'Ожидается число, получено «много»',
      where: 'категория «biology», карта «m65»',
      path: 'categories[0].cards[1].weight',
    })
  })

  it('без позиции и места — только сообщение', () => {
    const f = formatIssue({ severity: 'error', code: 'archive.missingPackJson', path: [] }, t())
    expect(f).toEqual({ severity: 'error', message: 'В архиве нет файла pack.json' })
  })

  it('размеры в байтах показываются в мегабайтах', () => {
    const f = formatIssue(
      { severity: 'error', code: 'file.tooLarge', path: [], params: { size: 31_457_280, max: 20_971_520 } },
      t(),
    )
    expect(f.message).toBe('Файл слишком большой: 30 МБ, можно не больше 20 МБ')
  })

  it('строгая граница и список допустимых значений — отдельные формулировки', () => {
    expect(
      formatIssue({ severity: 'error', code: 'schema.tooSmall', path: ['w'], params: { min: 0, exclusive: 1 } }, t()).message,
    ).toBe('Значение должно быть больше 0')
    expect(formatIssue({ severity: 'error', code: 'schema.tooSmall', path: ['w'], params: { min: 1 } }, t()).message).toBe(
      'Значение должно быть не меньше 1',
    )
    expect(
      formatIssue({ severity: 'error', code: 'schema.invalidValue', path: [], params: { value: '7', allowed: '1' } }, t())
        .message,
    ).toBe('Недопустимое значение «7». Допустимо: 1')
  })

  it('для каждого кода есть перевод на русский и английский без «сырых» ключей и пустых {{…}}', async () => {
    const params = {
      size: 1, max: 1, min: 1, file: 'f', reason: 'r', name: 'n', parent: 'p', element: 'e', lang: 'ru', count: 2,
      field: 'id', expected: 'number', received: 'string', value: 'v', key: 'k', version: 2, supported: 1,
      message: 'm', id: 'x', category: 'c', have: 1, need: 2, kind: 'card', allowed: 'a', effect: 'e', target: 't',
    }
    for (const lng of ['ru', 'en'] as const) {
      await i18n.changeLanguage(lng)
      for (const code of PACK_ISSUE_CODES) {
        const m = formatIssue({ severity: 'error', code, path: [], params }, t()).message
        expect(m, `${lng}: ${code}`).not.toContain('packIssues')
        expect(m, `${lng}: ${code}`).not.toMatch(/\{\{/)
      }
    }
    await i18n.changeLanguage('ru')
  })
})
