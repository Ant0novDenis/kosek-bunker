/** Проблема в паке. Текст сообщения строится в интерфейсе по `code` и `params` (ru/en). */
export interface PackIssue {
  severity: 'error' | 'warning'
  code: PackIssueCode
  /** Путь в модели пака: ['categories', 2, 'cards', 5, 'weight']. */
  path: (string | number)[]
  params?: Record<string, string | number>
  /** Человекочитаемое место: id категории/карты, если путь их задевает. */
  where?: { category?: string; card?: string; catastrophe?: string }
  /** Для XML — позиция элемента или атрибута. */
  line?: number
  column?: number
}

export const PACK_ISSUE_CODES = [
  // файл и архив
  'file.tooLarge',
  'file.unknownType',
  'archive.invalid',
  'archive.tooLarge',
  'archive.missingPackJson',
  'archive.badJson',
  'archive.imageTooLarge',
  'archive.imageBadType',
  'archive.unexpectedFile',
  // XML
  'xml.malformed',
  'xml.doctypeForbidden',
  'xml.wrongRoot',
  'xml.unknownElement',
  'xml.unknownAttribute',
  'xml.unexpectedText',
  'xml.tooDeep',
  'xml.duplicateTranslation',
  'xml.expectedOneCondition',
  // схема
  'schema.required',
  'schema.invalidType',
  'schema.empty',
  'schema.tooShort',
  'schema.tooLong',
  'schema.tooSmall',
  'schema.tooBig',
  'schema.tooFewItems',
  'schema.tooManyItems',
  'schema.invalidId',
  'schema.invalidTag',
  'schema.invalidLanguage',
  'schema.invalidImageName',
  'schema.invalidValue',
  'schema.unknownKey',
  'schema.unknownConditionType',
  'schema.unknownEffectType',
  'schema.unsupportedFormat',
  'schema.invalid',
  // смысл
  'pack.duplicateId',
  'pack.unknownCategory',
  'pack.unknownCard',
  'pack.missingTranslation',
  'pack.undeclaredLanguage',
  'pack.duplicateLanguage',
  'pack.conditionTooDeep',
  'pack.emptyCategory',
  'pack.notEnoughCards',
  'pack.requiresLaterCategory',
  'pack.minGreaterThanMax',
  'pack.missingImage',
  'pack.duplicateTag',
  'pack.notEnoughBunkerCards',
  'pack.effectNeedsTarget',
  'pack.effectBadTarget',
  'pack.effectNotForEvents',
  'pack.rangeMismatch',
  'pack.badRange',
] as const

export type PackIssueCode = (typeof PACK_ISSUE_CODES)[number]

/** ['categories', 2, 'cards', 5] → 'categories[2].cards[5]' */
export function formatPath(path: readonly (string | number)[]): string {
  let out = ''
  for (const seg of path) {
    if (typeof seg === 'number') out += `[${seg}]`
    else out += out ? `.${seg}` : seg
  }
  return out
}

export const hasErrors = (issues: readonly PackIssue[]) => issues.some((i) => i.severity === 'error')
