import { describe, expect, it, vi } from 'vitest'
import { withFsRetry } from './fsRetry'

const fsError = (code: string) => Object.assign(new Error(code), { code })

describe('withFsRetry', () => {
  it('повторяет при EPERM/EBUSY/EACCES и возвращает результат', () => {
    const sleep = vi.fn()
    const op = vi
      .fn()
      .mockImplementationOnce(() => {
        throw fsError('EPERM')
      })
      .mockImplementationOnce(() => {
        throw fsError('EBUSY')
      })
      .mockReturnValue('ok')
    expect(withFsRetry(op, { sleep, delayMs: 10 })).toBe('ok')
    expect(op).toHaveBeenCalledTimes(3)
    expect(sleep.mock.calls).toEqual([[10], [20]])
  })
  it('сдаётся после attempts и бросает последнюю ошибку', () => {
    const op = vi.fn(() => {
      throw fsError('EACCES')
    })
    expect(() => withFsRetry(op, { attempts: 3, sleep: () => {} })).toThrow('EACCES')
    expect(op).toHaveBeenCalledTimes(3)
  })
  it('другие ошибки не повторяет', () => {
    const op = vi.fn(() => {
      throw fsError('ENOENT')
    })
    expect(() => withFsRetry(op, { sleep: () => {} })).toThrow('ENOENT')
    expect(op).toHaveBeenCalledTimes(1)
  })
})
