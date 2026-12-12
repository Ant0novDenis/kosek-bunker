export type Language = 'ru' | 'en'
export const LANGUAGES: readonly Language[] = ['ru', 'en']

/** Язык по умолчанию по списку предпочитаемых языков системы/браузера. */
const RU_FAMILY = new Set(['ru', 'be', 'uk', 'kk', 'ky', 'uz', 'tg', 'hy', 'az', 'ka'])

export function detectLanguage(preferred: readonly string[]): Language {
  for (const tag of preferred) {
    const primary = tag.toLowerCase().split(/[-_]/)[0] ?? ''
    if (primary === 'en') return 'en'
    if (RU_FAMILY.has(primary)) return 'ru'
  }
  return 'en'
}

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (LANGUAGES as readonly string[]).includes(value)
}
