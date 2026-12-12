// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ClientErrorReport } from '@shared/clientError'
import { ClientErrorReportSchema } from '@shared/clientError'
import { installGlobalErrorHandlers } from './reporter'

let cleanup: (() => void) | undefined
afterEach(() => cleanup?.())

function fireError(err: Error, filename = 'app.js') {
  window.dispatchEvent(new ErrorEvent('error', { error: err, message: err.message, filename, lineno: 10, colno: 5 }))
}
function fireRejection(reason: unknown) {
  const ev = new Event('unhandledrejection') as Event & { reason: unknown }
  ev.reason = reason
  window.dispatchEvent(ev)
}

describe('installGlobalErrorHandlers', () => {
  it('отправляет отчёт о глобальной ошибке с источником', () => {
    const reports: ClientErrorReport[] = []
    cleanup = installGlobalErrorHandlers(window, (r) => reports.push(r)).uninstall
    fireError(new TypeError('x is undefined'))
    expect(reports).toHaveLength(1)
    expect(reports[0]).toMatchObject({ kind: 'error', message: 'x is undefined', source: 'app.js:10:5' })
    expect(reports[0]!.err).toMatchObject({ name: 'TypeError' })
    expect(ClientErrorReportSchema.safeParse(reports[0]).success).toBe(true)
  })

  it('отправляет отчёт о необработанном промисе', () => {
    const reports: ClientErrorReport[] = []
    cleanup = installGlobalErrorHandlers(window, (r) => reports.push(r)).uninstall
    fireRejection(new Error('сеть недоступна'))
    expect(reports[0]).toMatchObject({ kind: 'unhandledrejection', message: 'сеть недоступна' })
  })

  it('не дублирует одинаковую ошибку подряд', () => {
    const report = vi.fn()
    cleanup = installGlobalErrorHandlers(window, report).uninstall
    const e = new Error('одно и то же')
    fireError(e)
    fireError(e)
    fireError(new Error('другое'))
    expect(report).toHaveBeenCalledTimes(2)
  })

  it('ограничивает частоту отчётов', () => {
    const report = vi.fn()
    cleanup = installGlobalErrorHandlers(window, report, { maxPerMinute: 3, now: () => 0 }).uninstall
    for (let i = 0; i < 10; i++) fireError(new Error(`ошибка ${i}`))
    expect(report).toHaveBeenCalledTimes(3)
  })

  it('снимает обработчики', () => {
    const report = vi.fn()
    installGlobalErrorHandlers(window, report).uninstall()
    // Без обработчиков событие считалось бы необработанной ошибкой самого теста — гасим его.
    const swallow = (e: Event) => e.preventDefault()
    window.addEventListener('error', swallow)
    fireError(new Error('после снятия'))
    window.removeEventListener('error', swallow)
    expect(report).not.toHaveBeenCalled()
  })

  it('ручной отчёт (например, из ErrorBoundary) проходит через те же правила', () => {
    const reports: ClientErrorReport[] = []
    const h = installGlobalErrorHandlers(window, (r) => reports.push(r))
    cleanup = h.uninstall
    h.reportManual('react', new Error('render failed'), { componentStack: '\n at App' })
    expect(reports[0]).toMatchObject({ kind: 'react', message: 'render failed', componentStack: '\n at App' })
  })

  it('не падает, если сама отправка отчёта бросила исключение', () => {
    cleanup = installGlobalErrorHandlers(window, () => {
      throw new Error('IPC закрыт')
    }).uninstall
    expect(() => fireError(new Error('исходная'))).not.toThrow()
  })
})
