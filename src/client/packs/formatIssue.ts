import type { TFunction } from 'i18next'
import { formatPath, type PackIssue } from '@core/pack/issues'

export interface FormattedIssue {
  severity: PackIssue['severity']
  /** «Строка 12, столбец 5» — для XML. */
  location?: string
  message: string
  /** «категория «biology», карта «f28»». */
  where?: string
  /** categories[0].cards[3].weight — для тех, кто правит файл руками. */
  path?: string
}

const MB = 1024 * 1024
const toMb = (bytes: unknown) => (typeof bytes === 'number' ? String(Number((bytes / MB).toFixed(1))) : '?')

export function formatIssue(issue: PackIssue, t: TFunction): FormattedIssue {
  const p = issue.params ?? {}
  const params: Record<string, unknown> = { ...p }
  if ('size' in p) params['sizeMb'] = toMb(p['size'])
  if ('max' in p && (issue.code.startsWith('file.') || issue.code.startsWith('archive.'))) params['maxMb'] = toMb(p['max'])
  if ('expected' in p) {
    params['expectedText'] = t(`packIssues.types.${String(p['expected'])}`, { defaultValue: String(p['expected']) })
  }
  let context: string | undefined
  if (issue.code === 'schema.tooSmall' && p['exclusive']) context = 'exclusive'
  if (issue.code === 'schema.invalidValue' && p['allowed'] !== undefined) context = 'allowed'

  const out: FormattedIssue = {
    severity: issue.severity,
    message: t(`packIssues.${issue.code}`, { ...params, ...(context ? { context } : {}) }),
  }
  if (issue.line !== undefined) {
    out.location =
      issue.column !== undefined
        ? t('packIssues.location', { line: issue.line, column: issue.column })
        : t('packIssues.locationLine', { line: issue.line })
  }
  const where = [
    issue.where?.catastrophe !== undefined ? t('packIssues.whereCatastrophe', { catastrophe: issue.where.catastrophe }) : undefined,
    issue.where?.category !== undefined ? t('packIssues.whereCategory', { category: issue.where.category }) : undefined,
    issue.where?.card !== undefined ? t('packIssues.whereCard', { card: issue.where.card }) : undefined,
  ].filter(Boolean)
  if (where.length) out.where = where.join(', ')
  if (issue.path.length) out.path = formatPath(issue.path)
  return out
}
