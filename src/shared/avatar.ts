/**
 * Аватар — маленькая картинка в data URL (клиент сжимает до 96×96).
 * Ограничение держит размер рассылаемого состояния лобби небольшим.
 */
export const AVATAR_MAX_BYTES = 12 * 1024

const AVATAR_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/

export function isValidAvatar(v: unknown): v is string {
  if (typeof v !== 'string') return false
  const m = AVATAR_RE.exec(v)
  if (!m) return false
  return Math.floor((m[2]!.length * 3) / 4) <= AVATAR_MAX_BYTES
}
