import { describe, expect, it } from 'vitest'
import { formatEntry, isLevelEnabled, sanitize, serializeError, DEFAULT_SANITIZE } from './format'

describe('isLevelEnabled', () => {
  it('пропускает уровни не ниже минимального', () => {
    expect(isLevelEnabled('error', 'warn')).toBe(true)
    expect(isLevelEnabled('warn', 'warn')).toBe(true)
    expect(isLevelEnabled('info', 'warn')).toBe(false)
    expect(isLevelEnabled('debug', 'info')).toBe(false)
    expect(isLevelEnabled('debug', 'debug')).toBe(true)
  })
})

describe('serializeError', () => {
  it('сохраняет имя, сообщение, стек и code', () => {
    const e = Object.assign(new TypeError('плохой ввод'), { code: 'E_BAD' })
    const s = serializeError(e)
    expect(s.name).toBe('TypeError')
    expect(s.message).toBe('плохой ввод')
    expect(s.stack).toContain('плохой ввод')
    expect(s.code).toBe('E_BAD')
  })

  it('разворачивает цепочку cause', () => {
    const root = new Error('нет файла')
    const e = new Error('не удалось загрузить пак', { cause: root })
    const s = serializeError(e)
    expect(s.cause?.message).toBe('нет файла')
  })

  it('не зацикливается на циклической цепочке cause', () => {
    const a = new Error('a') as Error & { cause?: unknown }
    const b = new Error('b', { cause: a })
    a.cause = b
    const s = serializeError(a)
    let depth = 0
    let cur: typeof s | undefined = s
    while (cur) {
      depth++
      cur = cur.cause
    }
    expect(depth).toBeLessThanOrEqual(6)
  })

  it('обрабатывает брошенные не-Error значения', () => {
    expect(serializeError('бум')).toMatchObject({ name: 'NonError', message: 'бум' })
    expect(serializeError({ reason: 42 })).toMatchObject({ name: 'NonError', message: '{"reason":42}' })
    expect(serializeError(undefined)).toMatchObject({ name: 'NonError', message: 'undefined' })
  })

  it('понимает уже сериализованную ошибку (пришедшую через IPC или сеть)', () => {
    const wire = { name: 'TypeError', message: 'x is undefined', stack: 'TypeError: x\n at a.js:1', extra: 1 }
    expect(serializeError(wire)).toEqual({ name: 'TypeError', message: 'x is undefined', stack: 'TypeError: x\n at a.js:1' })
    const withCause = { name: 'Error', message: 'верх', cause: { name: 'Error', message: 'низ' } }
    expect(serializeError(withCause).cause).toEqual({ name: 'Error', message: 'низ' })
  })

  it('раскрывает AggregateError', () => {
    const s = serializeError(new AggregateError([new Error('x'), new Error('y')], 'много ошибок'))
    expect(s.errors?.map((e) => e.message)).toEqual(['x', 'y'])
  })
})

describe('sanitize', () => {
  it('скрывает секреты на любой глубине, без учёта регистра', () => {
    const out = sanitize({ nick: 'Kosek', authToken: 'abc', nested: { Password: 'p', list: [{ secret: 's' }] } })
    expect(out).toEqual({
      nick: 'Kosek',
      authToken: '[REDACTED]',
      nested: { Password: '[REDACTED]', list: [{ secret: '[REDACTED]' }] },
    })
  })

  it('обрезает длинные строки и указывает, сколько отрезано', () => {
    const out = sanitize('a'.repeat(30), { ...DEFAULT_SANITIZE, maxStringLength: 10 })
    expect(out).toBe('aaaaaaaaaa…[+20]')
  })

  it('обрезает длинные массивы и объекты', () => {
    const opts = { ...DEFAULT_SANITIZE, maxArrayLength: 3, maxKeys: 2 }
    expect(sanitize([1, 2, 3, 4, 5], opts)).toEqual([1, 2, 3, '…[+2]'])
    expect(sanitize({ a: 1, b: 2, c: 3 }, opts)).toEqual({ a: 1, b: 2, '…': '[+1 keys]' })
  })

  it('ограничивает глубину и находит циклы', () => {
    const deep = { a: { b: { c: { d: 1 } } } }
    expect(sanitize(deep, { ...DEFAULT_SANITIZE, maxDepth: 2 })).toEqual({ a: { b: '[Depth]' } })
    const cyclic: Record<string, unknown> = { name: 'x' }
    cyclic.self = cyclic
    expect(sanitize(cyclic)).toEqual({ name: 'x', self: '[Circular]' })
  })

  it('превращает особые значения в сериализуемые', () => {
    const out = sanitize({
      big: 10n,
      when: new Date('2026-12-12T10:00:00.000Z'),
      fn: function named() {},
      map: new Map([['k', 1]]),
      set: new Set([1, 2]),
      err: new Error('внутри'),
      undef: undefined,
    }) as Record<string, unknown>
    expect(out.big).toBe('10n')
    expect(out.when).toBe('2026-12-12T10:00:00.000Z')
    expect(out.fn).toBe('[Function named]')
    expect(out.map).toEqual({ k: 1 })
    expect(out.set).toEqual([1, 2])
    expect(out.err).toMatchObject({ name: 'Error', message: 'внутри' })
    expect(out.undef).toBe('[undefined]')
  })
})

describe('formatEntry', () => {
  it('даёт одну строку JSON с переводом строки', () => {
    const line = formatEntry({ time: '2026-12-12T10:00:00.000Z', level: 'info', module: 'test', msg: 'привет\nмир' })
    expect(line.endsWith('\n')).toBe(true)
    expect(line.slice(0, -1)).not.toContain('\n')
    expect(JSON.parse(line)).toEqual({ time: '2026-12-12T10:00:00.000Z', level: 'info', module: 'test', msg: 'привет\nмир' })
  })

  it('не бросает на несериализуемых данных', () => {
    const line = formatEntry({ time: 't', level: 'error', module: 'm', msg: 'x', data: { big: 1n } })
    const parsed = JSON.parse(line)
    expect(parsed.msg).toBe('x')
    expect(parsed.data).toBeDefined()
  })
})
