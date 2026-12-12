import type { ClientErrorReport } from '@shared/clientError'
import { serializeError } from '@shared/log/format'
import { createRateLimiter } from '@shared/rateLimit'

export type ReportFn = (report: ClientErrorReport) => void

export interface ErrorTarget {
  addEventListener(type: 'error' | 'unhandledrejection', listener: (ev: Event) => void): void
  removeEventListener(type: 'error' | 'unhandledrejection', listener: (ev: Event) => void): void
}

export interface ReporterOptions {
  /** Ограничение частоты: не больше N отчётов в минуту. */
  maxPerMinute?: number
  now?: () => number
}

/**
 * Ставит глобальные обработчики `error` и `unhandledrejection`. Одинаковые ошибки подряд
 * не дублируются, частота ограничена. Возвращает функцию снятия обработчиков и ручной отчёт.
 */
export function installGlobalErrorHandlers(
  target: ErrorTarget,
  report: ReportFn,
  opts: ReporterOptions = {},
): { uninstall: () => void; reportManual: (kind: ClientErrorReport['kind'], err: unknown, extra?: Partial<ClientErrorReport>) => void } {
  const limiter = createRateLimiter(opts.maxPerMinute ?? 20, 60_000, opts.now)
  let lastSignature = ''

  const send = (kind: ClientErrorReport['kind'], err: unknown, extra: Partial<ClientErrorReport> = {}) => {
    try {
      const serialized = serializeError(err)
      const signature = `${kind}|${serialized.name}|${serialized.message}|${extra.source ?? ''}`
      if (signature === lastSignature) return
      lastSignature = signature
      if (!limiter.tryTake()) return
      const { name, message, stack } = serialized
      const r: ClientErrorReport = {
        kind,
        message: truncate(message, 4000),
        err: { name: truncate(name, 200), message: truncate(message, 4000), ...(stack ? { stack: truncate(stack, 20000) } : {}) },
        ...extra,
      }
      const loc = (globalThis as { location?: { href?: string } }).location?.href
      if (loc && !r.url) r.url = truncate(loc, 2000)
      const ua = (globalThis as { navigator?: { userAgent?: string } }).navigator?.userAgent
      if (ua && !r.userAgent) r.userAgent = truncate(ua, 500)
      report(r)
    } catch {
      // Отчёт об ошибке не должен порождать новую ошибку.
    }
  }

  const onError = (ev: Event) => {
    const e = ev as ErrorEvent
    const source = e.filename ? `${e.filename}:${e.lineno ?? 0}:${e.colno ?? 0}` : undefined
    send('error', e.error ?? e.message, source ? { source } : {})
  }
  const onRejection = (ev: Event) => {
    send('unhandledrejection', (ev as Event & { reason?: unknown }).reason)
  }

  target.addEventListener('error', onError)
  target.addEventListener('unhandledrejection', onRejection)
  return {
    uninstall: () => {
      target.removeEventListener('error', onError)
      target.removeEventListener('unhandledrejection', onRejection)
    },
    reportManual: send,
  }
}

function truncate(s: string, max: number): string {
  return s.length > max ? s.slice(0, max) : s
}
