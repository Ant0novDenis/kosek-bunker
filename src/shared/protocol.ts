import { z } from 'zod'
import type { GameView } from '@core/game/view'
import type { GameSettings } from '@core/game/settings'
import type { LocalizedText } from '@core/pack/types'
import { ClientErrorReportSchema } from './clientError'

/** Меняется при несовместимых изменениях протокола. */
export const PROTOCOL_VERSION = 1
export const MAX_MESSAGE_BYTES = 1024 * 1024

const Id = z.string().min(1).max(64)
const Role = z.enum(['player', 'spectator'])

const GameActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('next'), step: z.number().int().optional() }),
  z.object({ type: z.literal('reveal'), slot: z.number().int().min(0).max(100), player: Id.optional() }),
  z.object({ type: z.literal('endTurn') }),
  z.object({ type: z.literal('vote'), target: Id.nullable() }),
  z.object({ type: z.literal('leaderPick'), players: z.array(Id).max(16) }),
  z.object({ type: z.literal('kick'), player: Id }),
  z.object({ type: z.literal('editCard'), player: Id, slot: z.number().int().min(0).max(100), card: Id }),
  z.object({ type: z.literal('setRevealed'), player: Id, slot: z.number().int().min(0).max(100), revealed: z.boolean() }),
  z.object({ type: z.literal('useAction'), index: z.number().int().min(0).max(100), target: Id.optional() }),
  z.object({ type: z.literal('eventVote'), target: Id }),
  z.object({ type: z.literal('volunteer') }),
  z.object({ type: z.literal('eventPick'), player: Id }),
  z.object({ type: z.literal('setIntro'), text: z.string().max(4000) }),
])

/** Изменение настроек партии: любое подмножество полей. Проверяется полной схемой на сервере. */
const SettingsPatch = z.record(z.string(), z.unknown())

export const ClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    protocol: z.number().int(),
    token: z.string().max(100).optional(),
    hostKey: z.string().max(100).optional(),
    screen: z.boolean().optional(),
  }),
  z.object({ type: z.literal('join'), name: z.string().max(200), role: Role, avatar: z.string().max(20_000).optional() }),
  z.object({ type: z.literal('updateProfile'), avatar: z.string().max(20_000).nullable() }),
  z.object({ type: z.literal('setRole'), member: Id, role: Role }),
  z.object({ type: z.literal('setLeader'), member: Id.nullable() }),
  z.object({ type: z.literal('kickMember'), member: Id }),
  z.object({ type: z.literal('transferHost'), member: Id }),
  z.object({ type: z.literal('bindMember'), member: Id, target: Id }),
  z.object({ type: z.literal('updateSettings'), patch: SettingsPatch }),
  z.object({ type: z.literal('start') }),
  z.object({ type: z.literal('addDummy') }),
  z.object({ type: z.literal('action'), action: GameActionSchema }),
  z.object({ type: z.literal('backToLobby') }),
  z.object({ type: z.literal('ping') }),
  z.object({ type: z.literal('clientError'), report: ClientErrorReportSchema }),
])
export type ClientMessage = z.infer<typeof ClientMessageSchema>

export type MemberRole = 'player' | 'spectator' | 'leader'

export interface LobbyMemberView {
  id: string
  name: string
  role: MemberRole
  isHost: boolean
  connected: boolean
  /** Тестовый игрок-пустышка (добавлен хостом, ничего не делает). */
  dummy?: boolean
  /** Аватар (data URL), виден всем. */
  avatar?: string
}

export interface PackChoice {
  id: string
  name: LocalizedText
  languages: string[]
  categories: { id: string; name: LocalizedText }[]
  cardCount: number
}

export interface LobbyView {
  name: string
  phase: 'lobby' | 'game'
  members: LobbyMemberView[]
  /** Отключённые участники партии, к местам которых можно привязать вошедшего (spec 11.1). */
  settings: GameSettings
  packs: PackChoice[]
  /** Можно ли начать и почему нет. */
  canStart: { ok: true } | { ok: false; code: string; params?: Record<string, string | number> }
}

export type ServerMessage =
  | { type: 'welcome'; protocol: number; memberId?: string; token?: string; isHost: boolean; serverNow: number }
  | { type: 'state'; lobby: LobbyView; game?: GameView; you?: { memberId: string; role: MemberRole; isHost: boolean }; serverNow: number }
  | { type: 'error'; code: string; params?: Record<string, string | number>; request?: string }
  | { type: 'pong'; serverNow: number }
  | { type: 'kicked' }

/** Коды ошибок сервера (кроме кодов движка партии). */
export const SERVER_ERROR_CODES = [
  'badMessage',
  'protocolMismatch',
  'helloRequired',
  'notMember',
  'alreadyMember',
  'nick.empty',
  'nick.tooLong',
  'nickTaken',
  'badAvatar',
  'lobbyFull',
  'forbidden',
  'unknownMember',
  'notInLobby',
  'notInGame',
  'badSettings',
  'packNotFound',
  'cannotStart',
  'rateLimited',
  'internal',
] as const
