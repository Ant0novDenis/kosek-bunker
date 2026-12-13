import type { PackIssue } from '@core/pack/issues'
import type { LocalizedText } from '@core/pack/types'

/** Краткие сведения о паке для списка. */
export interface PackSummary {
  id: string
  name: LocalizedText
  version: string
  author?: string
  languages: string[]
  builtIn: boolean
  /** Встроенный пак изменён пользователем (правка хранится в папке паков, исходный можно вернуть). */
  modified?: boolean
  categoryCount: number
  cardCount: number
  warningCount: number
}

/** Файл в папке паков, который не удалось прочитать. Его можно удалить из интерфейса. */
export interface BrokenPackFile {
  file: string
  issues: PackIssue[]
}

export interface PackList {
  packs: PackSummary[]
  broken: BrokenPackFile[]
}

export type PackImportOutcome =
  | { ok: true; summary: PackSummary; issues: PackIssue[]; replaced: boolean }
  | { ok: false; reason: 'invalid'; issues: PackIssue[] }
  | { ok: false; reason: 'exists'; id: string; issues: PackIssue[] }
  | { ok: false; reason: 'builtIn'; id: string }
  | { ok: false; reason: 'cancelled' }

/** Ответ на импорт: при `exists` token позволяет повторить импорт того же файла с заменой. */
export type PackImportResponse = PackImportOutcome & { fileName?: string; token?: string }

export type PackExportFormat = 'xml' | 'archive'

export type PackSaveResult =
  | { ok: true; issues: PackIssue[] }
  | { ok: false; reason: 'invalid'; issues: PackIssue[] }
  | { ok: false; reason: 'builtIn' | 'exists'; id: string }

export type PackActionResult<T = object> =
  | ({ ok: true } & T)
  | { ok: false; reason: 'cancelled' }
  | { ok: false; reason: 'error'; message: string }
