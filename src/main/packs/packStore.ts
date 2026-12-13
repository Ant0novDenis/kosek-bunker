import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { readPackArchive, writePackArchive, type PackBundle } from '@core/pack/archive'
import { importPackFile } from '@core/pack/importFile'
import type { Pack } from '@core/pack/types'
import { exportPackXml } from '@core/pack/xml/exportXml'
import type { Logger } from '@shared/log/logger'
import { withFsRetry } from '../fsRetry'
import type { BrokenPackFile, PackImportOutcome, PackList, PackSaveResult, PackSummary } from '@shared/packs'
import { validatePack } from '@core/pack/validate'

export interface PackStoreOptions {
  /** Папка пользовательских паков (<id>.bunkerpack). */
  dir: string
  /** Встроенные паки (стандартный). Их нельзя удалить или заменить. */
  builtIns: PackBundle[]
  log: Logger
}

export interface PackStore {
  list(): PackList
  get(id: string): PackBundle | undefined
  importFile(fileName: string, bytes: Uint8Array, opts?: { replace?: boolean }): PackImportOutcome
  /** Копия пака с новым id; возвращает id копии. */
  duplicate(id: string): string
  /** Удаляет пользовательский пак (встроенный — нельзя). */
  remove(id: string): void
  /** Удаляет нечитаемый файл из папки паков. */
  removeBroken(file: string): void
  exportXml(id: string): string
  exportArchive(id: string): Uint8Array
  /** Сохранить пак из редактора. previousId — прежний id, если его сменили. */
  savePack(pack: unknown, previousId?: string): PackSaveResult
}

const EXT = '.bunkerpack'
const COPY_SUFFIX: Record<string, string> = { ru: ' (копия)', en: ' (copy)' }

interface Entry {
  bundle: PackBundle
  file?: string
  warningCount: number
}

export function createPackStore(opts: PackStoreOptions): PackStore {
  const log = opts.log.child('packs')
  mkdirSync(opts.dir, { recursive: true })

  const builtIn = new Map(opts.builtIns.map((b) => [b.pack.id, { bundle: b, warningCount: 0 } as Entry]))
  const user = new Map<string, Entry>()
  /** Правки встроенных паков: файл в папке паков с id встроенного. */
  const overrides = new Map<string, Entry>()
  const broken: BrokenPackFile[] = []

  // Загрузка папки: битые файлы не мешают остальным.
  for (const file of readdirSync(opts.dir).filter((f) => f.endsWith(EXT)).sort()) {
    try {
      const r = readPackArchive(new Uint8Array(readFileSync(join(opts.dir, file))))
      if (!r.bundle) {
        log.warn('не удалось прочитать пак из папки', { file, issues: r.issues.slice(0, 10) })
        broken.push({ file, issues: r.issues })
        continue
      }
      const id = r.bundle.pack.id
      if (builtIn.has(id) && !overrides.has(id)) {
        overrides.set(id, { bundle: r.bundle, file, warningCount: r.issues.length })
        continue
      }
      if (builtIn.has(id) || user.has(id)) {
        log.warn('пак с таким id уже загружен, файл пропущен', { file, id })
        broken.push({ file, issues: [{ severity: 'error', code: 'pack.duplicateId', path: ['id'], params: { id, kind: 'pack' } }] })
        continue
      }
      user.set(id, { bundle: r.bundle, file, warningCount: r.issues.length })
    } catch (e) {
      log.error('ошибка чтения файла пака', { file, err: e })
      broken.push({ file, issues: [{ severity: 'error', code: 'archive.invalid', path: [], params: { reason: String(e) } }] })
    }
  }
  log.info('паки загружены', { dir: opts.dir, builtIn: builtIn.size, user: user.size, broken: broken.length })

  const entry = (id: string) => overrides.get(id) ?? builtIn.get(id) ?? user.get(id)
  const mustGet = (id: string) => {
    const e = entry(id)
    if (!e) throw new Error(`pack not found: ${id}`)
    return e
  }

  const persist = (bundle: PackBundle, previousFile?: string): string => {
    const file = `${bundle.pack.id}${EXT}`
    const target = join(opts.dir, file)
    const tmp = `${target}.${process.pid}.tmp`
    try {
      writeFileSync(tmp, writePackArchive(bundle))
      withFsRetry(() => renameSync(tmp, target))
    } catch (e) {
      rmSync(tmp, { force: true })
      log.error('не удалось сохранить пак', { id: bundle.pack.id, target, err: e })
      throw e
    }
    if (previousFile && previousFile !== file) withFsRetry(() => rmSync(join(opts.dir, previousFile), { force: true }))
    return file
  }

  return {
    list() {
      const byName = (a: PackSummary, b: PackSummary) => displayName(a).localeCompare(displayName(b))
      return {
        packs: [
          ...[...builtIn.keys()].map((id) => (overrides.has(id) ? { ...summarize(overrides.get(id)!, true), modified: true } : summarize(builtIn.get(id)!, true))),
          ...[...user.values()].map((e) => summarize(e, false)).sort(byName),
        ],
        broken: [...broken],
      }
    },

    get: (id) => entry(id)?.bundle,

    importFile(fileName, bytes, importOpts = {}) {
      const r = importPackFile(fileName, bytes)
      if (!r.bundle) {
        log.info('импорт пака отклонён: ошибки в файле', {
          fileName,
          errors: r.issues.filter((i) => i.severity === 'error').slice(0, 10),
        })
        return { ok: false, reason: 'invalid', issues: r.issues }
      }
      const id = r.bundle.pack.id
      if (builtIn.has(id)) return { ok: false, reason: 'builtIn', id }
      const existing = user.get(id)
      if (existing && !importOpts.replace) return { ok: false, reason: 'exists', id, issues: r.issues }
      const file = persist(r.bundle, existing?.file)
      const e: Entry = { bundle: r.bundle, file, warningCount: r.issues.length }
      user.set(id, e)
      log.info('пак импортирован', { fileName, id, replaced: !!existing, warnings: r.issues.length })
      return { ok: true, summary: summarize(e, false), issues: r.issues, replaced: !!existing }
    },

    duplicate(id) {
      const src = mustGet(id).bundle
      let newId = `${id}-copy`
      for (let n = 2; entry(newId); n++) newId = `${id}-copy-${n}`
      const pack: Pack = structuredClone(src.pack)
      pack.id = newId.slice(0, 64)
      pack.name = Object.fromEntries(
        Object.entries(pack.name).map(([lang, text]) => [lang, text + (COPY_SUFFIX[lang] ?? COPY_SUFFIX['en'])]),
      )
      const bundle: PackBundle = { pack, images: new Map(src.images) }
      user.set(pack.id, { bundle, file: persist(bundle), warningCount: mustGet(id).warningCount })
      log.info('создана копия пака', { from: id, id: pack.id })
      return pack.id
    },

    remove(id) {
      if (builtIn.has(id)) {
        // «Вернуть исходный»: убираем правку, остаётся встроенный пак.
        const o = overrides.get(id)
        if (!o) throw new Error(`cannot remove built-in pack: ${id}`)
        if (o.file) withFsRetry(() => rmSync(join(opts.dir, o.file!), { force: true }))
        overrides.delete(id)
        log.info('встроенный пак возвращён к исходному', { id })
        return
      }
      const e = user.get(id)
      if (!e) throw new Error(`pack not found: ${id}`)
      if (e.file) withFsRetry(() => rmSync(join(opts.dir, e.file!), { force: true }))
      user.delete(id)
      log.info('пак удалён', { id })
    },

    removeBroken(file) {
      const idx = broken.findIndex((b) => b.file === file)
      if (idx === -1 || basename(file) !== file) throw new Error(`not a broken pack file: ${file}`)
      const path = join(opts.dir, file)
      if (existsSync(path)) withFsRetry(() => rmSync(path))
      broken.splice(idx, 1)
      log.info('удалён нечитаемый файл пака', { file })
    },

    savePack(raw, previousId) {
      const r = validatePack(raw)
      if (!r.pack) return { ok: false, reason: 'invalid', issues: r.issues }
      const pack = r.pack
      if (builtIn.has(pack.id) || (previousId !== undefined && builtIn.has(previousId))) {
        // Встроенный пак правится на месте (без смены id); правка — файл в папке паков.
        if (pack.id !== previousId) return { ok: false, reason: 'builtIn', id: pack.id }
        const prevO = overrides.get(pack.id)
        const bundle: PackBundle = { pack, images: (prevO ?? builtIn.get(pack.id)!).bundle.images }
        overrides.set(pack.id, { bundle, file: persist(bundle, prevO?.file), warningCount: r.issues.length })
        log.info('встроенный пак изменён', { id: pack.id, warnings: r.issues.length })
        return { ok: true, issues: r.issues }
      }
      if (pack.id !== previousId && user.has(pack.id) && previousId !== undefined) return { ok: false, reason: 'exists', id: pack.id }
      const prev = user.get(previousId ?? pack.id) ?? user.get(pack.id)
      const bundle: PackBundle = { pack, images: prev?.bundle.images ?? new Map() }
      const file = persist(bundle, prev?.file)
      if (previousId && previousId !== pack.id) user.delete(previousId)
      user.set(pack.id, { bundle, file, warningCount: r.issues.length })
      log.info('пак сохранён из редактора', { id: pack.id, previousId, warnings: r.issues.length })
      return { ok: true, issues: r.issues }
    },

    exportXml: (id) => exportPackXml(mustGet(id).bundle.pack),
    exportArchive: (id) => writePackArchive(mustGet(id).bundle),
  }
}

function summarize(e: Entry, builtIn: boolean): PackSummary {
  const p = e.bundle.pack
  return {
    id: p.id,
    name: p.name,
    version: p.version,
    ...(p.author ? { author: p.author } : {}),
    languages: p.languages,
    builtIn,
    categoryCount: p.categories.length,
    cardCount: p.categories.reduce((n, c) => n + c.cards.length, 0),
    warningCount: e.warningCount,
  }
}

function displayName(s: PackSummary): string {
  return s.name[s.languages[0] ?? ''] ?? Object.values(s.name)[0] ?? s.id
}
