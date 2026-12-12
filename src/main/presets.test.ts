import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLogger } from '@shared/log/logger'
import { createPresetStore } from './presets'

let dir: string
let lines: string[]
const log = () => createLogger({ sink: { write: (l) => void lines.push(l) }, module: 't' })
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kb-presets-'))
  lines = []
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('PresetStore', () => {
  it('сохраняет, перезаписывает по имени, удаляет; переживает перезапуск', () => {
    const file = join(dir, 'presets.json')
    const s = createPresetStore(file, log())
    expect(s.list()).toEqual([])
    s.save({ name: 'Быстрая', settings: { timers: { speech: 30, discussion: 60, justification: 15, voting: 30 } } })
    s.save({ name: 'С ведущим', settings: { tieRule: 'leader' } })
    s.save({ name: 'Быстрая', settings: { votingMode: 'anonymous' } })
    expect(createPresetStore(file, log()).list()).toEqual([
      { name: 'Быстрая', settings: { votingMode: 'anonymous' } },
      { name: 'С ведущим', settings: { tieRule: 'leader' } },
    ])
    s.remove('С ведущим')
    expect(JSON.parse(readFileSync(file, 'utf8'))).toHaveLength(1)
  })

  it('битый файл не роняет: пустой список и предупреждение; неверные записи отбрасываются', () => {
    const file = join(dir, 'presets.json')
    writeFileSync(file, '{ мусор')
    expect(createPresetStore(file, log()).list()).toEqual([])
    expect(lines.some((l) => l.includes('"warn"'))).toBe(true)
    writeFileSync(file, JSON.stringify([{ name: 'ок', settings: { votingMode: 'open' } }, { name: 'плохо', settings: { votingMode: 'тайное' } }, 42]))
    expect(createPresetStore(file, log()).list()).toEqual([{ name: 'ок', settings: { votingMode: 'open' } }])
  })

  it('пустое или слишком длинное имя — ошибка', () => {
    const s = createPresetStore(join(dir, 'p.json'), log())
    expect(() => s.save({ name: '  ', settings: {} })).toThrow()
    expect(() => s.save({ name: 'x'.repeat(61), settings: {} })).toThrow()
  })
})
