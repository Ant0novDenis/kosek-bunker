import { describe, expect, it } from 'vitest'
import { createLogger, type LogSink } from './logger'

function memorySink() {
  const lines: string[] = []
  const sink: LogSink = { write: (l) => void lines.push(l) }
  return { sink, lines, entries: () => lines.map((l) => JSON.parse(l)) }
}
const fixedNow = () => new Date('2026-12-12T10:00:00.000Z')

describe('createLogger', () => {
  it('пишет запись с временем, уровнем, модулем и сообщением', () => {
    const m = memorySink()
    const log = createLogger({ sink: m.sink, module: 'server', now: fixedNow })
    log.info('сервер запущен', { port: 47800 })
    expect(m.entries()).toEqual([
      { time: '2026-12-12T10:00:00.000Z', level: 'info', module: 'server', msg: 'сервер запущен', data: { port: 47800 } },
    ])
  })

  it('отбрасывает записи ниже минимального уровня; уровень можно сменить', () => {
    const m = memorySink()
    const log = createLogger({ sink: m.sink, module: 'm', minLevel: 'info', now: fixedNow })
    log.debug('скрыто')
    log.info('видно')
    log.setLevel('debug')
    log.debug('теперь видно')
    expect(log.getLevel()).toBe('debug')
    expect(m.entries().map((e) => e.msg)).toEqual(['видно', 'теперь видно'])
  })

  it('сериализует err отдельно от остальных данных', () => {
    const m = memorySink()
    const log = createLogger({ sink: m.sink, module: 'packs', now: fixedNow })
    log.error('не удалось импортировать XML', { err: new Error('строка 3: незакрытый тег'), file: 'my.xml' })
    const [e] = m.entries()
    expect(e.err).toMatchObject({ name: 'Error', message: 'строка 3: незакрытый тег' })
    expect(e.data).toEqual({ file: 'my.xml' })
  })

  it('child добавляет подмодуль и контекст', () => {
    const m = memorySink()
    const log = createLogger({ sink: m.sink, module: 'server', now: fixedNow })
    const ws = log.child('ws', { client: 'phone-1' }).child('msg')
    ws.warn('неизвестное сообщение')
    const [e] = m.entries()
    expect(e.module).toBe('server.ws.msg')
    expect(e.ctx).toEqual({ client: 'phone-1' })
  })

  it('child разделяет уровень с родителем', () => {
    const m = memorySink()
    const log = createLogger({ sink: m.sink, module: 'a', minLevel: 'warn', now: fixedNow })
    const c = log.child('b')
    c.info('скрыто')
    log.setLevel('info')
    c.info('видно')
    expect(m.entries().map((e) => e.msg)).toEqual(['видно'])
  })

  it('добавляет общий контекст (версия, партия, фаза)', () => {
    const m = memorySink()
    const log = createLogger({
      sink: m.sink,
      module: 'game',
      now: fixedNow,
      context: () => ({ version: '0.1.0', gameId: 'g1', phase: 'voting' }),
    })
    log.child('vote', { round: 2 }).info('голос принят')
    expect(m.entries()[0].ctx).toEqual({ version: '0.1.0', gameId: 'g1', phase: 'voting', round: 2 })
  })

  it('скрывает токены во входных данных', () => {
    const m = memorySink()
    const log = createLogger({ sink: m.sink, module: 'auth', now: fixedNow })
    log.info('вход', { nick: 'Kosek', token: 'секрет' })
    expect(m.entries()[0].data).toEqual({ nick: 'Kosek', token: '[REDACTED]' })
  })

  it('не бросает, если упал sink или context', () => {
    const log = createLogger({
      sink: { write: () => { throw new Error('диск полон') } },
      module: 'm',
      context: () => { throw new Error('контекст сломан') },
    })
    expect(() => log.error('что-то')).not.toThrow()
  })
})
