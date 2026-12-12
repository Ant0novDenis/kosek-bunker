/** Минимальные корректные паки для тестов (не используется в приложении). */
import type { Pack } from './types'

export function cards(prefix: string, n: number, extra: Partial<Pack['categories'][number]['cards'][number]> = {}) {
  return Array.from({ length: n }, (_, i) => ({
    id: `${prefix}${i + 1}`,
    text: { ru: `${prefix} ${i + 1}`, en: `${prefix} ${i + 1}` },
    tags: [] as string[],
    weight: 1,
    ...extra,
  }))
}

export function minimalPack(): Pack {
  return {
    formatVersion: 1,
    id: 'test',
    version: '1.0.0',
    languages: ['ru', 'en'],
    name: { ru: 'Тест', en: 'Test' },
    categories: [
      { id: 'biology', name: { ru: 'Биология', en: 'Biology' }, firstRound: false, perPlayer: 1, cards: cards('bio', 16) },
      { id: 'profession', name: { ru: 'Профессия', en: 'Profession' }, firstRound: true, perPlayer: 1, cards: cards('prof', 16) },
    ],
  }
}

/** Глубокая копия, чтобы портить пак в тестах. */
export const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T
