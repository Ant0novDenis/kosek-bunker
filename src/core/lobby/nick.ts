export const NICK_MAX = 20

export type NickCheck = { ok: true; nick: string } | { ok: false; code: 'nick.empty' | 'nick.tooLong' }

const chars = (s: string) => [...s]

/** Ник: пробелы по краям обрезаются, внутренние схлопываются; 1–20 символов. */
export function normalizeNick(raw: string): NickCheck {
  // eslint-disable-next-line no-control-regex
  const nick = raw.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim()
  if (!nick) return { ok: false, code: 'nick.empty' }
  if (chars(nick).length > NICK_MAX) return { ok: false, code: 'nick.tooLong' }
  return { ok: true, nick }
}

/** Ник свободен (без учёта регистра)? Если нет — вариант с номером: «Kosek 2», «Kosek 3»… */
export function nickSuggestion(nick: string, taken: readonly string[]): string | undefined {
  const used = new Set(taken.map((t) => t.toLocaleLowerCase()))
  if (!used.has(nick.toLocaleLowerCase())) return undefined
  for (let n = 2; ; n++) {
    const suffix = ` ${n}`
    const base = chars(nick).slice(0, NICK_MAX - suffix.length).join('').trimEnd()
    const candidate = base + suffix
    if (!used.has(candidate.toLocaleLowerCase())) return candidate
  }
}
