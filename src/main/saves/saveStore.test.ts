import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { ourFiles } from '../testFiles'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, HOST, newGame } from '@core/game/testkit'
import { createLogger } from '@shared/log/logger'
import type { RoomSnapshot } from '../../server/room'
import { createSaveStore } from './saveStore'

let dir: string
let lines: string[]
const log = () => createLogger({ sink: { write: (l) => void lines.push(l) }, module: 't' })
const snap = (savedAt: number, round = 0): RoomSnapshot => {
  let game = newGame(4)
  if (round > 0) game = act(game, HOST, { type: 'next' })
  return {
    format: 1,
    savedAt,
    name: 'Лобби',
    settings: game.settings,
    members: game.players.map((p) => ({
      id: p.id,
      name: p.name,
      role: 'player',
      isHost: p.id === 'p1',
      token: `t-${p.id}`,
    })),
    game,
  }
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'kb-saves-'))
  lines = []
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('SaveStore', () => {
  it('пишет и читает последний снимок, хранит не больше трёх', () => {
    const s = createSaveStore(dir, log())
    for (let i = 1; i <= 5; i++) s.write(snap(i * 1000))
    expect(ourFiles(dir).sort()).toEqual(['current.1.json', 'current.2.json', 'current.json'])
    expect(createSaveStore(dir, log()).load()!.savedAt).toBe(5000)
  })

  it('повреждённый последний снимок → берётся предыдущий и пишется предупреждение', () => {
    const s = createSaveStore(dir, log())
    s.write(snap(1000))
    s.write(snap(2000))
    writeFileSync(join(dir, 'current.json'), '{ обрыв')
    expect(s.load()!.savedAt).toBe(1000)
    expect(lines.some((l) => l.includes('"warn"') && l.includes('current.json'))).toBe(true)
  })

  it('снимок неверной структуры не принимается', () => {
    const s = createSaveStore(dir, log())
    writeFileSync(join(dir, 'current.json'), JSON.stringify({ format: 99 }))
    expect(s.load()).toBeUndefined()
    expect(() => s.parse(JSON.stringify({ format: 1, name: 'x' }))).toThrow()
  })

  it('info для «Продолжить партию»', () => {
    const s = createSaveStore(dir, log())
    expect(s.info()).toBeUndefined()
    s.write(snap(5000, 1))
    expect(s.info()).toEqual({ name: 'Лобби', savedAt: 5000, round: 1, phase: 'turns', players: 4 })
  })

  it('clear удаляет все снимки', () => {
    const s = createSaveStore(dir, log())
    s.write(snap(1))
    s.write(snap(2))
    s.clear()
    expect(ourFiles(dir)).toEqual([])
    expect(s.load()).toBeUndefined()
  })

  it('экспорт и разбор файла для переноса на другой ПК', () => {
    const s = createSaveStore(dir, log())
    expect(s.exportText()).toBeUndefined()
    s.write(snap(7000, 1))
    const text = s.exportText()!
    const other = createSaveStore(mkdtempSync(join(tmpdir(), 'kb-saves2-')), log())
    expect(other.parse(text).game!.round).toBe(1)
    expect(() => other.parse('не json')).toThrow()
  })

  it('временных файлов не остаётся', () => {
    const s = createSaveStore(dir, log())
    s.write(snap(1))
    expect(ourFiles(dir).some((f) => f.endsWith('.tmp'))).toBe(false)
    expect(existsSync(join(dir, 'current.json'))).toBe(true)
  })
})
