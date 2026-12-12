import type { TFunction } from 'i18next'

/** Код ошибки сервера или движка → текст. */
export function translateError(t: TFunction, code: string, params: Record<string, unknown> = {}): string {
  for (const ns of ['serverErrors', 'gameErrors']) {
    const text = t(`${ns}.${code}`, { ...params, defaultValue: '' })
    if (text) return text
  }
  return code
}
