import { readdirSync } from 'node:fs'

/**
 * Файлы папки без временных копий антивируса. На Windows антивирус при проверке
 * свежего файла иногда кладёт рядом копию с именем ЗАГЛАВНЫМИ буквами и .tmp
 * (пойман на тесте: «CURRENT.1.JSON.tmp»). Наши файлы всегда в нижнем регистре.
 */
export function ourFiles(dir: string): string[] {
  return readdirSync(dir).filter((f) => !(f.endsWith('.tmp') && f !== f.toLowerCase()))
}
