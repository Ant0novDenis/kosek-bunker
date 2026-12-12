/**
 * Формат записей лога. Чистый модуль (без Node/DOM): используется и в главном процессе,
 * и в клиенте (для подготовки ошибок перед отправкой хосту).
 */

export type LogLevel = 'error' | 'warn' | 'info' | 'debug'
export const LOG_LEVELS: readonly LogLevel[] = ['error', 'warn', 'info', 'debug']

/** true, если запись уровня `level` должна попасть в лог при минимальном уровне `minLevel`. */
export function isLevelEnabled(level: LogLevel, minLevel: LogLevel): boolean {
  return LOG_LEVELS.indexOf(level) <= LOG_LEVELS.indexOf(minLevel)
}

export interface SerializedError {
  name: string
  message: string
  stack?: string
  code?: string
  cause?: SerializedError
  errors?: SerializedError[]
}

/** Превращает что угодно брошенное в сериализуемый объект, включая цепочку `cause`. */
export function serializeError(err: unknown): SerializedError {
  return serializeErrorInner(err, new Set(), 0)
}

const MAX_CAUSE_DEPTH = 5

function serializeErrorInner(err: unknown, seen: Set<unknown>, depth: number): SerializedError {
  if (!(err instanceof Error)) {
    if (isErrorLike(err)) return fromErrorLike(err, seen, depth)
    return { name: 'NonError', message: describeNonError(err) }
  }
  seen.add(err)
  const out: SerializedError = { name: err.name, message: err.message }
  if (err.stack) out.stack = err.stack
  const code = (err as { code?: unknown }).code
  if (typeof code === 'string' || typeof code === 'number') out.code = String(code)
  const cause = (err as { cause?: unknown }).cause
  if (cause !== undefined && depth < MAX_CAUSE_DEPTH && !seen.has(cause)) {
    out.cause = serializeErrorInner(cause, seen, depth + 1)
  }
  if (err instanceof AggregateError && Array.isArray(err.errors)) {
    out.errors = err.errors.slice(0, 20).map((e) => serializeErrorInner(e, new Set(seen), depth + 1))
  }
  return out
}

interface ErrorLike {
  name: string
  message: string
  stack?: unknown
  code?: unknown
  cause?: unknown
}

/** Ошибка, уже прошедшая через JSON (IPC, WebSocket): объект с текстовыми name и message. */
function isErrorLike(value: unknown): value is ErrorLike {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return typeof v['name'] === 'string' && typeof v['message'] === 'string'
}

function fromErrorLike(err: ErrorLike, seen: Set<unknown>, depth: number): SerializedError {
  seen.add(err)
  const out: SerializedError = { name: err.name, message: err.message }
  if (typeof err.stack === 'string') out.stack = err.stack
  if (typeof err.code === 'string' || typeof err.code === 'number') out.code = String(err.code)
  if (err.cause !== undefined && depth < MAX_CAUSE_DEPTH && !seen.has(err.cause)) {
    out.cause = serializeErrorInner(err.cause, seen, depth + 1)
  }
  return out
}

function describeNonError(value: unknown): string {
  if (typeof value === 'string') return value
  if (value === undefined) return 'undefined'
  try {
    return JSON.stringify(value) ?? String(value)
  } catch {
    return String(value)
  }
}

export interface SanitizeOptions {
  maxStringLength: number
  maxDepth: number
  maxKeys: number
  maxArrayLength: number
}

export const DEFAULT_SANITIZE: SanitizeOptions = {
  maxStringLength: 2000,
  maxDepth: 6,
  maxKeys: 50,
  maxArrayLength: 50,
}

/**
 * Готовит входные данные к записи в лог: скрывает секреты (token, password, secret,
 * authorization), обрезает длинные строки/массивы, обрабатывает циклы, Error, BigInt, Map, Set.
 */
export function sanitize(value: unknown, opts: SanitizeOptions = DEFAULT_SANITIZE): unknown {
  return sanitizeInner(value, opts, 0, new WeakSet())
}

const SENSITIVE_KEY = /token|password|passwd|secret|authorization|cookie/i

function sanitizeInner(value: unknown, opts: SanitizeOptions, depth: number, seen: WeakSet<object>): unknown {
  switch (typeof value) {
    case 'string':
      return value.length > opts.maxStringLength
        ? `${value.slice(0, opts.maxStringLength)}…[+${value.length - opts.maxStringLength}]`
        : value
    case 'number':
    case 'boolean':
      return value
    case 'bigint':
      return `${value}n`
    case 'undefined':
      return '[undefined]'
    case 'symbol':
      return value.toString()
    case 'function':
      return `[Function ${value.name || 'anonymous'}]`
  }
  if (value === null) return null
  const obj = value as object
  if (obj instanceof Date) return Number.isNaN(obj.getTime()) ? '[Invalid Date]' : obj.toISOString()
  if (obj instanceof Error) return serializeError(obj)
  if (seen.has(obj)) return '[Circular]'
  if (depth >= opts.maxDepth) return '[Depth]'
  seen.add(obj)
  try {
    if (obj instanceof Map) {
      return sanitizeInner(Object.fromEntries(obj), opts, depth, seen)
    }
    if (obj instanceof Set) {
      return sanitizeInner([...obj], opts, depth, seen)
    }
    if (Array.isArray(obj)) {
      const out = obj.slice(0, opts.maxArrayLength).map((v) => sanitizeInner(v, opts, depth + 1, seen))
      if (obj.length > opts.maxArrayLength) out.push(`…[+${obj.length - opts.maxArrayLength}]`)
      return out
    }
    const keys = Object.keys(obj)
    const out: Record<string, unknown> = {}
    for (const key of keys.slice(0, opts.maxKeys)) {
      out[key] = SENSITIVE_KEY.test(key)
        ? '[REDACTED]'
        : sanitizeInner((obj as Record<string, unknown>)[key], opts, depth + 1, seen)
    }
    if (keys.length > opts.maxKeys) out['…'] = `[+${keys.length - opts.maxKeys} keys]`
    return out
  } finally {
    seen.delete(obj)
  }
}

export interface LogEntry {
  time: string
  level: LogLevel
  module: string
  msg: string
  data?: unknown
  err?: SerializedError
  ctx?: Record<string, unknown>
}

/** Одна строка JSON Lines (с переводом строки в конце). Никогда не бросает. */
export function formatEntry(entry: LogEntry): string {
  try {
    return JSON.stringify(entry) + '\n'
  } catch {
    // Данные не сериализуются (например, BigInt) — прогоняем всё через sanitize.
    try {
      return JSON.stringify(sanitize(entry)) + '\n'
    } catch (e) {
      return (
        JSON.stringify({
          time: entry.time,
          level: entry.level,
          module: entry.module,
          msg: String(entry.msg),
          data: `[unserializable: ${e instanceof Error ? e.message : String(e)}]`,
        }) + '\n'
      )
    }
  }
}
