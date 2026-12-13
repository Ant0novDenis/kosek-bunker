import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { GameSettingsSchema } from '@core/game/settings'
import type { Logger } from '@shared/log/logger'
import type { RoomSnapshot } from '../../server/room'
import { withFsRetry } from '../fsRetry'

export interface SaveInfo {
  name: string
  savedAt: number
  round: number
  phase: string
  players: number
}

export interface SaveStore {
  /** Записать снимок (атомарно, с ротацией: хранится 3 последних). */
  write(snapshot: RoomSnapshot): void
  /** Последний читаемый снимок; повреждённые пропускаются с предупреждением. */
  load(): RoomSnapshot | undefined
  info(): SaveInfo | undefined
  clear(): void
  /** Снимок → текст файла для переноса на другой ПК. */
  exportText(): string | undefined
  /** Текст файла → снимок (с проверкой). Бросает при ошибке. */
  parse(text: string): RoomSnapshot
}

const SnapshotSchema = z.object({
  format: z.literal(1),
  savedAt: z.number(),
  name: z.string().max(200),
  settings: GameSettingsSchema,
  members: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      role: z.enum(['player', 'spectator', 'leader']),
      isHost: z.boolean(),
      token: z.string(),
      dummy: z.boolean().optional(),
    }),
  ),
  game: z
    .looseObject({ format: z.literal(1), phase: z.string(), round: z.number(), players: z.array(z.unknown()), step: z.number() })
    .optional(),
})

const FILES = ['current.json', 'current.1.json', 'current.2.json']

export function createSaveStore(dir: string, log: Logger): SaveStore {
  const slog = log.child('saves')
  mkdirSync(dir, { recursive: true })
  const path = (i: number) => join(dir, FILES[i]!)

  const parse = (text: string): RoomSnapshot => {
    const r = SnapshotSchema.safeParse(JSON.parse(text))
    if (!r.success) throw new Error(`invalid save: ${r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`)
    return r.data as unknown as RoomSnapshot
  }

  const load = (): RoomSnapshot | undefined => {
    for (let i = 0; i < FILES.length; i++) {
      if (!existsSync(path(i))) continue
      try {
        return parse(readFileSync(path(i), 'utf8'))
      } catch (e) {
        slog.warn('снимок партии повреждён, пробую предыдущий', { file: FILES[i], err: e })
      }
    }
    return undefined
  }

  return {
    write(snapshot) {
      const tmp = `${path(0)}.tmp`
      writeFileSync(tmp, JSON.stringify(snapshot))
      for (let i = FILES.length - 1; i > 0; i--) {
        if (existsSync(path(i - 1))) withFsRetry(() => renameSync(path(i - 1), path(i)))
      }
      withFsRetry(() => renameSync(tmp, path(0)))
    },
    load,
    info() {
      const s = load()
      if (!s) return undefined
      return {
        name: s.name,
        savedAt: s.savedAt,
        round: s.game?.round ?? 0,
        phase: s.game?.phase ?? 'lobby',
        players: s.game?.players.length ?? 0,
      }
    },
    clear() {
      for (let i = 0; i < FILES.length; i++) withFsRetry(() => rmSync(path(i), { force: true }))
      slog.info('сохранение партии удалено')
    },
    exportText() {
      const s = load()
      return s ? JSON.stringify(s, null, 1) : undefined
    },
    parse,
  }
}
