import { describe, expect, it } from 'vitest'
import { createSetting, type StorageLike } from './localSettings'

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial }
  return {
    data,
    getItem: (k) => (k in data ? data[k]! : null),
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  }
}
const isString = (v: unknown): v is string => typeof v === 'string'

describe('createSetting', () => {
  it('возвращает значение по умолчанию, если ничего не сохранено', () => {
    expect(createSetting(memoryStorage(), 'kb.nick', '', isString).get()).toBe('')
  })
  it('сохраняет и читает значение как JSON', () => {
    const st = memoryStorage()
    const s = createSetting(st, 'kb.nick', '', isString)
    s.set('Kosek')
    expect(st.data['kb.nick']).toBe('"Kosek"')
    expect(createSetting(st, 'kb.nick', '', isString).get()).toBe('Kosek')
  })
  it('битый JSON или чужой тип → значение по умолчанию', () => {
    expect(createSetting(memoryStorage({ k: '{oops' }), 'k', 'def', isString).get()).toBe('def')
    expect(createSetting(memoryStorage({ k: '42' }), 'k', 'def', isString).get()).toBe('def')
  })
  it('не бросает, если хранилище недоступно (приватный режим, квота)', () => {
    const broken: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
      removeItem: () => {},
    }
    const s = createSetting(broken, 'k', 'def', isString)
    expect(s.get()).toBe('def')
    expect(() => s.set('x')).not.toThrow()
    expect(s.get()).toBe('x') // значение держится в памяти до перезапуска
  })
})
