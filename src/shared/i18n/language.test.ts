import { describe, expect, it } from 'vitest'
import { detectLanguage, isLanguage } from './language'

describe('detectLanguage', () => {
  it('выбирает первый поддерживаемый язык из списка', () => {
    expect(detectLanguage(['ru-RU', 'en-US'])).toBe('ru')
    expect(detectLanguage(['en-GB', 'ru'])).toBe('en')
    expect(detectLanguage(['de-DE', 'ru-RU'])).toBe('ru')
  })
  it('считает белорусский, украинский и казахский ближе к русскому интерфейсу', () => {
    expect(detectLanguage(['be-BY'])).toBe('ru')
    expect(detectLanguage(['uk'])).toBe('ru')
    expect(detectLanguage(['kk-KZ'])).toBe('ru')
  })
  it('по умолчанию — английский', () => {
    expect(detectLanguage([])).toBe('en')
    expect(detectLanguage(['fr-FR', 'de'])).toBe('en')
  })
  it('не учитывает регистр', () => {
    expect(detectLanguage(['RU'])).toBe('ru')
  })
})

describe('isLanguage', () => {
  it('проверяет значение', () => {
    expect(isLanguage('ru')).toBe(true)
    expect(isLanguage('de')).toBe(false)
    expect(isLanguage(5)).toBe(false)
  })
})
