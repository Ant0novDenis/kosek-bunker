import { formatEntry, isLevelEnabled, sanitize, serializeError, type LogEntry, type LogLevel } from './format'

export interface LogSink {
  write(line: string): void
}

/** Дополнительные сведения к записи. `err` сериализуется отдельно, остальное — в `data`. */
export interface LogExtra {
  err?: unknown
  [key: string]: unknown
}

export interface Logger {
  error(msg: string, extra?: LogExtra): void
  warn(msg: string, extra?: LogExtra): void
  info(msg: string, extra?: LogExtra): void
  debug(msg: string, extra?: LogExtra): void
  /** Логгер подмодуля: module = `${parent}.${name}`, ctx объединяется. */
  child(name: string, ctx?: Record<string, unknown>): Logger
  setLevel(level: LogLevel): void
  getLevel(): LogLevel
}

export interface LoggerOptions {
  sink: LogSink
  module: string
  minLevel?: LogLevel
  now?: () => Date
  /** Общий контекст, вычисляемый при каждой записи (версия, id партии, фаза). */
  context?: () => Record<string, unknown> | undefined
}

interface Shared {
  sink: LogSink
  level: LogLevel
  now: () => Date
  context?: () => Record<string, unknown> | undefined
}

export function createLogger(opts: LoggerOptions): Logger {
  const shared: Shared = {
    sink: opts.sink,
    level: opts.minLevel ?? 'info',
    now: opts.now ?? (() => new Date()),
    context: opts.context,
  }
  return makeLogger(shared, opts.module, {})
}

function makeLogger(shared: Shared, module: string, ctx: Record<string, unknown>): Logger {
  const write = (level: LogLevel, msg: string, extra?: LogExtra) => {
    if (!isLevelEnabled(level, shared.level)) return
    try {
      const entry: LogEntry = { time: shared.now().toISOString(), level, module, msg }
      if (extra) {
        const { err, ...rest } = extra
        if (Object.keys(rest).length > 0) entry.data = sanitize(rest)
        if (err !== undefined) entry.err = serializeError(err)
      }
      let common: Record<string, unknown> | undefined
      try {
        common = shared.context?.()
      } catch (e) {
        common = { contextError: e instanceof Error ? e.message : String(e) }
      }
      const fullCtx = { ...common, ...ctx }
      if (Object.keys(fullCtx).length > 0) entry.ctx = sanitize(fullCtx) as Record<string, unknown>
      shared.sink.write(formatEntry(entry))
    } catch (e) {
      // Логгер не должен ронять приложение. Последний рубеж — консоль.
      try {
        const c = (globalThis as { console?: { error(...args: unknown[]): void } }).console
        c?.error('[logger] failed to write log entry', module, msg, e)
      } catch {
        /* ничего не поделать */
      }
    }
  }
  return {
    error: (msg, extra) => write('error', msg, extra),
    warn: (msg, extra) => write('warn', msg, extra),
    info: (msg, extra) => write('info', msg, extra),
    debug: (msg, extra) => write('debug', msg, extra),
    child: (name, childCtx) => makeLogger(shared, `${module}.${name}`, { ...ctx, ...childCtx }),
    setLevel: (level) => {
      shared.level = level
    },
    getLevel: () => shared.level,
  }
}
