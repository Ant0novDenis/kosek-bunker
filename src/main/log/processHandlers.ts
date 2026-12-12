import type { Logger } from '@shared/log/logger'

/** Минимум от `process`, нужный для перехвата — чтобы можно было тестировать на фейке. */
export interface ProcessLike {
  on(event: 'uncaughtException', listener: (err: unknown, origin?: string) => void): unknown
  on(event: 'unhandledRejection', listener: (reason: unknown) => void): unknown
  on(event: 'warning', listener: (warning: unknown) => void): unknown
}

/** Перехватывает необработанные ошибки главного процесса и пишет их в лог. */
export function installProcessErrorHandlers(proc: ProcessLike, log: Logger): void {
  const plog = log.child('process')
  proc.on('uncaughtException', (err, origin) => {
    plog.error('uncaughtException в главном процессе', { err, origin })
  })
  proc.on('unhandledRejection', (reason) => {
    plog.error('unhandledRejection в главном процессе', { err: reason })
  })
  proc.on('warning', (warning) => {
    plog.warn('предупреждение Node.js', { err: warning })
  })
}
