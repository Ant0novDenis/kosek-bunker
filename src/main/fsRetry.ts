const RETRYABLE = new Set(['EPERM', 'EBUSY', 'EACCES'])

const sleepSync = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)

/**
 * Повтор файловой операции при кратких блокировках Windows (антивирус, индексатор):
 * EPERM, EBUSY, EACCES. Остальные ошибки — сразу наружу.
 */
export function withFsRetry<T>(op: () => T, opts: { attempts?: number; delayMs?: number; sleep?: (ms: number) => void } = {}): T {
  const attempts = opts.attempts ?? 5
  const delay = opts.delayMs ?? 25
  const sleep = opts.sleep ?? sleepSync
  for (let i = 1; ; i++) {
    try {
      return op()
    } catch (e) {
      const code = (e as { code?: string }).code
      if (!code || !RETRYABLE.has(code) || i >= attempts) throw e
      sleep(delay * i)
    }
  }
}
