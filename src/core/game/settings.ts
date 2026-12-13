import { z } from 'zod'
import { ID_PATTERN } from '../pack/types'

const seconds = (def: number) => z.number().int().min(0).max(3600).default(def)

/** Настройки партии (spec 6). Таймер 0 — выключен. */
export const GameSettingsSchema = z.object({
  packId: z.string().regex(ID_PATTERN).default('standard'),
  /** true — партию ведёт ведущий (он не играет). */
  leaderMode: z.boolean().default(false),
  /** Участвующие категории; не задано — все категории пака. */
  categories: z.array(z.string().regex(ID_PATTERN)).max(50).optional(),
  /** Не задано — авто (⌊N/2⌋). */
  seats: z.number().int().min(1).max(15).optional(),
  /** Раундов с голосованием. Не задано — авто (min(5, изгнаний)). */
  rounds: z.number().int().min(1).max(10).optional(),
  /** Первые раунды без голосования: игроки успевают открыть 3–4 черты до первого изгнания. */
  quietRounds: z.number().int().min(0).max(5).default(2),
  timers: z
    .object({
      speech: seconds(60),
      discussion: seconds(180),
      justification: seconds(30),
      voting: seconds(60),
    })
    .default({ speech: 60, discussion: 180, justification: 30, voting: 60 }),
  votingMode: z.enum(['open', 'anonymous']).default('open'),
  /** Повторная ничья: изгнать всех, никого, или решает ведущий (без ведущего — хост). */
  tieRule: z.enum(['all', 'none', 'leader']).default('leader'),
  actionCards: z
    .object({ enabled: z.boolean().default(true), perPlayer: z.number().int().min(0).max(5).default(2) })
    .default({ enabled: true, perPlayer: 2 }),
  threats: z.boolean().default(true),
  /** События и испытания в начале раундов (если они есть в паке). */
  events: z.boolean().default(false),
  /** Сколько ждать голос отключённого игрока, затем — воздержание. */
  disconnectedVoteWait: seconds(60),
})

export type GameSettings = z.infer<typeof GameSettingsSchema>

export const defaultSettings = (): GameSettings => GameSettingsSchema.parse({})
