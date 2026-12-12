import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { createLogger, type LogSink } from '@shared/log/logger'
import { installProcessErrorHandlers, type ProcessLike } from './processHandlers'

function setup() {
  const lines: string[] = []
  const sink: LogSink = { write: (l) => void lines.push(l) }
  const log = createLogger({ sink, module: 'main', minLevel: 'debug' })
  const proc = new EventEmitter()
  installProcessErrorHandlers(proc as unknown as ProcessLike, log)
  return { proc, entries: () => lines.map((l) => JSON.parse(l)) }
}

describe('installProcessErrorHandlers', () => {
  it('пишет uncaughtException в лог уровня error со стеком', () => {
    const { proc, entries } = setup()
    proc.emit('uncaughtException', new Error('упало'), 'uncaughtException')
    const [e] = entries()
    expect(e.level).toBe('error')
    expect(e.module).toBe('main.process')
    expect(e.msg).toContain('uncaughtException')
    expect(e.err).toMatchObject({ message: 'упало' })
    expect(e.data).toEqual({ origin: 'uncaughtException' })
  })
  it('пишет unhandledRejection, в том числе не-Error причины', () => {
    const { proc, entries } = setup()
    proc.emit('unhandledRejection', 'просто строка')
    expect(entries()[0]).toMatchObject({ level: 'error', err: { name: 'NonError', message: 'просто строка' } })
  })
  it('пишет предупреждения Node уровня warn', () => {
    const { proc, entries } = setup()
    proc.emit('warning', Object.assign(new Error('MaxListeners'), { name: 'MaxListenersExceededWarning' }))
    expect(entries()[0]).toMatchObject({ level: 'warn', err: { name: 'MaxListenersExceededWarning' } })
  })
})
