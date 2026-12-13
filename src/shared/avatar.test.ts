import { describe, expect, it } from 'vitest'
import { AVATAR_MAX_BYTES, isValidAvatar } from './avatar'

describe('isValidAvatar', () => {
  it('принимает маленькие PNG/JPEG/WebP в data URL', () => {
    expect(isValidAvatar('data:image/jpeg;base64,/9j/4AAQ')).toBe(true)
    expect(isValidAvatar('data:image/png;base64,iVBORw0KGgo=')).toBe(true)
    expect(isValidAvatar('data:image/webp;base64,UklGRg==')).toBe(true)
  })
  it('отклоняет чужие типы, ссылки, мусор и слишком большие', () => {
    expect(isValidAvatar('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false)
    expect(isValidAvatar('https://example.com/a.png')).toBe(false)
    expect(isValidAvatar('data:image/png;base64,не base64!')).toBe(false)
    expect(isValidAvatar(42)).toBe(false)
    expect(isValidAvatar('data:image/png;base64,' + 'A'.repeat(Math.ceil((AVATAR_MAX_BYTES * 4) / 3) + 8))).toBe(false)
  })
})
