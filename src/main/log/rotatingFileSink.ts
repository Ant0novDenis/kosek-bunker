import { appendFileSync, existsSync, mkdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { LogSink } from '@shared/log/logger'

export interface RotatingFileSinkOptions {
  dir: string
  /** Имя файла без расширения: app → app.log, app.1.log, … */
  baseName?: string
  maxBytes: number
  /** Сколько файлов хранить всего, включая текущий. */
  maxFiles: number
}

export interface RotatingFileSink extends LogSink {
  readonly currentFile: string
}

/**
 * Синхронная запись в файл с ротацией по размеру. Синхронно — чтобы запись об ошибке
 * успела попасть на диск, даже если процесс сразу после неё упадёт.
 */
export function createRotatingFileSink(opts: RotatingFileSinkOptions): RotatingFileSink {
  const base = opts.baseName ?? 'app'
  const maxFiles = Math.max(1, Math.floor(opts.maxFiles))
  const fileAt = (i: number) => join(opts.dir, i === 0 ? `${base}.log` : `${base}.${i}.log`)
  const current = fileAt(0)

  mkdirSync(opts.dir, { recursive: true })
  let size = existsSync(current) ? statSync(current).size : 0

  const rotate = () => {
    const oldest = fileAt(maxFiles - 1)
    if (existsSync(oldest)) rmSync(oldest, { force: true })
    for (let i = maxFiles - 2; i >= 0; i--) {
      const from = fileAt(i)
      if (existsSync(from)) renameSync(from, fileAt(i + 1))
    }
    size = 0
  }

  return {
    currentFile: current,
    write(line: string) {
      const bytes = Buffer.byteLength(line, 'utf8')
      if (size > 0 && size + bytes > opts.maxBytes) {
        if (maxFiles > 1) rotate()
        else {
          rmSync(current, { force: true })
          size = 0
        }
      }
      appendFileSync(current, line, 'utf8')
      size += bytes
    },
  }
}
