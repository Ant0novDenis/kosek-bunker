import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createRotatingFileSink } from './rotatingFileSink'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kb-log-'))
})
afterEach(() => {
  rmSync(dir, { recursive: true, force: true })
})

const line = (n: number) => `line-${String(n).padStart(3, '0')}\n` // 9 байт

describe('createRotatingFileSink', () => {
  it('создаёт папку и дописывает строки в app.log', () => {
    const logs = join(dir, 'nested', 'logs')
    const sink = createRotatingFileSink({ dir: logs, maxBytes: 1000, maxFiles: 3 })
    sink.write(line(1))
    sink.write(line(2))
    expect(sink.currentFile).toBe(join(logs, 'app.log'))
    expect(readFileSync(join(logs, 'app.log'), 'utf8')).toBe(line(1) + line(2))
  })

  it('ротирует, когда следующая строка превысит maxBytes', () => {
    const sink = createRotatingFileSink({ dir, maxBytes: 20, maxFiles: 3 })
    sink.write(line(1))
    sink.write(line(2)) // 18 байт
    sink.write(line(3)) // 27 > 20 → ротация
    expect(readFileSync(join(dir, 'app.1.log'), 'utf8')).toBe(line(1) + line(2))
    expect(readFileSync(join(dir, 'app.log'), 'utf8')).toBe(line(3))
  })

  it('хранит не больше maxFiles файлов, удаляя самые старые', () => {
    const sink = createRotatingFileSink({ dir, maxBytes: 10, maxFiles: 3 })
    for (let i = 1; i <= 6; i++) sink.write(line(i)) // каждая строка — свой файл
    expect(readdirSync(dir).sort()).toEqual(['app.1.log', 'app.2.log', 'app.log'])
    expect(readFileSync(join(dir, 'app.log'), 'utf8')).toBe(line(6))
    expect(readFileSync(join(dir, 'app.1.log'), 'utf8')).toBe(line(5))
    expect(readFileSync(join(dir, 'app.2.log'), 'utf8')).toBe(line(4))
  })

  it('учитывает размер уже существующего файла после перезапуска', () => {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'app.log'), line(1) + line(2))
    const sink = createRotatingFileSink({ dir, maxBytes: 20, maxFiles: 2 })
    sink.write(line(3))
    expect(readFileSync(join(dir, 'app.1.log'), 'utf8')).toBe(line(1) + line(2))
    expect(readFileSync(join(dir, 'app.log'), 'utf8')).toBe(line(3))
  })

  it('считает размер в байтах, а не в символах (кириллица)', () => {
    const sink = createRotatingFileSink({ dir, maxBytes: 12, maxFiles: 2 })
    sink.write('ббб\n') // 7 байт
    sink.write('ббб\n') // 14 > 12 → ротация
    expect(readFileSync(join(dir, 'app.log'), 'utf8')).toBe('ббб\n')
  })

  it('пишет строку даже если она одна больше maxBytes', () => {
    const sink = createRotatingFileSink({ dir, maxBytes: 5, maxFiles: 2 })
    sink.write('очень длинная строка\n')
    expect(readFileSync(join(dir, 'app.log'), 'utf8')).toBe('очень длинная строка\n')
  })
})
