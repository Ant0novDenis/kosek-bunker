import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate'
import type { PackIssue } from './issues'
import { IMAGE_PATTERN, PACK_LIMITS, type Pack } from './types'
import { validatePack } from './validate'

/** Пак вместе с картинками. Ключ images — имя файла внутри папки images/. */
export interface PackBundle {
  pack: Pack
  images: Map<string, Uint8Array>
}

export interface ArchiveReadResult {
  bundle?: PackBundle
  issues: PackIssue[]
}

const PACK_JSON = 'pack.json'
const IMAGES_DIR = 'images/'

/** Чтение .bunkerpack (zip: pack.json + images/*). Никогда не бросает. */
export function readPackArchive(bytes: Uint8Array): ArchiveReadResult {
  const issues: PackIssue[] = []
  const err = (code: PackIssue['code'], params?: PackIssue['params']) =>
    issues.push({ severity: 'error', code, path: [], ...(params ? { params } : {}) })
  const warn = (code: PackIssue['code'], params?: PackIssue['params']) =>
    issues.push({ severity: 'warning', code, path: [], ...(params ? { params } : {}) })

  if (bytes.length > PACK_LIMITS.maxFileBytes) {
    err('file.tooLarge', { size: bytes.length, max: PACK_LIMITS.maxFileBytes })
    return { issues }
  }

  let files: Record<string, Uint8Array>
  let declaredTotal = 0
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        declaredTotal += f.originalSize
        return declaredTotal <= PACK_LIMITS.maxFileBytes
      },
    })
  } catch (e) {
    err('archive.invalid', { reason: e instanceof Error ? e.message : String(e) })
    return { issues }
  }
  const actualTotal = Object.values(files).reduce((n, f) => n + f.length, 0)
  if (declaredTotal > PACK_LIMITS.maxFileBytes || actualTotal > PACK_LIMITS.maxFileBytes) {
    err('archive.tooLarge', { max: PACK_LIMITS.maxFileBytes })
    return { issues }
  }

  const images = new Map<string, Uint8Array>()
  let packJson: Uint8Array | undefined
  for (const [name, data] of Object.entries(files)) {
    if (name.endsWith('/')) continue // папка
    if (name === PACK_JSON) {
      packJson = data
      continue
    }
    const imageName = name.startsWith(IMAGES_DIR) ? name.slice(IMAGES_DIR.length) : undefined
    if (imageName === undefined || !IMAGE_PATTERN.test(imageName)) {
      warn('archive.unexpectedFile', { file: name })
      continue
    }
    if (data.length > PACK_LIMITS.maxImageBytes) {
      err('archive.imageTooLarge', { file: imageName, size: data.length, max: PACK_LIMITS.maxImageBytes })
      continue
    }
    if (!sniffImage(data)) {
      err('archive.imageBadType', { file: imageName })
      continue
    }
    images.set(imageName, data)
  }

  if (!packJson) {
    err('archive.missingPackJson')
    return { issues }
  }
  let raw: unknown
  try {
    raw = JSON.parse(strFromU8(packJson))
  } catch (e) {
    err('archive.badJson', { reason: e instanceof Error ? e.message : String(e) })
    return { issues }
  }

  const result = validatePack(raw, { images: new Set(images.keys()) })
  issues.push(...result.issues)
  if (!result.pack || issues.some((i) => i.severity === 'error')) return { issues }
  return { bundle: { pack: result.pack, images }, issues }
}

export function writePackArchive(bundle: PackBundle): Uint8Array {
  const files: Zippable = { [PACK_JSON]: strToU8(JSON.stringify(bundle.pack, null, 2)) }
  for (const [name, data] of bundle.images) {
    // Картинки уже сжаты — не тратим время на повторное сжатие.
    files[IMAGES_DIR + name] = [data, { level: 0 }]
  }
  return zipSync(files, { level: 6 })
}

/** PNG, JPEG или WebP — по сигнатуре, а не по расширению. */
export function sniffImage(b: Uint8Array): 'png' | 'jpeg' | 'webp' | undefined {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (
    b.length >= 12 &&
    b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
    b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
  )
    return 'webp'
  return undefined
}
