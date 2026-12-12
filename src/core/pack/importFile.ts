import { strFromU8 } from 'fflate'
import { readPackArchive, type PackBundle } from './archive'
import type { PackIssue } from './issues'
import { importPackXml } from './xml/importXml'

export type PackFileType = 'xml' | 'archive' | 'unknown'

/** Тип файла по содержимому (расширение — только подсказка). */
export function detectPackFileType(_fileName: string, bytes: Uint8Array): PackFileType {
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) return 'archive'
  let i = 0
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) i = 3 // BOM
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) i++
  return bytes[i] === 0x3c /* < */ ? 'xml' : 'unknown'
}

export interface PackFileImportResult {
  bundle?: PackBundle
  issues: PackIssue[]
}

/** Импорт файла пака любого поддерживаемого типа. Никогда не бросает. */
export function importPackFile(fileName: string, bytes: Uint8Array): PackFileImportResult {
  try {
    switch (detectPackFileType(fileName, bytes)) {
      case 'archive':
        return readPackArchive(bytes)
      case 'xml': {
        const bad = firstInvalidUtf8(bytes)
        if (bad !== -1) {
          return {
            issues: [{ severity: 'error', code: 'xml.malformed', path: [], params: { reason: `not UTF-8 (byte ${bad})` } }],
          }
        }
        let text = strFromU8(bytes)
        if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
        const r = importPackXml(text)
        return r.pack ? { bundle: { pack: r.pack, images: new Map() }, issues: r.issues } : { issues: r.issues }
      }
      case 'unknown':
        return { issues: [{ severity: 'error', code: 'file.unknownType', path: [], params: { file: fileName } }] }
    }
  } catch (e) {
    return { issues: [{ severity: 'error', code: 'schema.invalid', path: [], params: { message: e instanceof Error ? e.message : String(e) } }] }
  }
}

/** Индекс первого байта, нарушающего UTF-8, или -1. */
export function firstInvalidUtf8(b: Uint8Array): number {
  let i = 0
  while (i < b.length) {
    const c = b[i]!
    let need: number
    if (c < 0x80) need = 0
    else if (c >= 0xc2 && c <= 0xdf) need = 1
    else if (c >= 0xe0 && c <= 0xef) need = 2
    else if (c >= 0xf0 && c <= 0xf4) need = 3
    else return i
    for (let k = 1; k <= need; k++) {
      const n = b[i + k]
      if (n === undefined || (n & 0xc0) !== 0x80) return i
    }
    i += need + 1
  }
  return -1
}
