import i18next from 'i18next'
import { initReactI18next } from 'react-i18next'
import { detectLanguage, isLanguage, type Language } from '@shared/i18n/language'
import { createSetting } from '../storage/localSettings'
import ru from './locales/ru.json'
import en from './locales/en.json'

export const i18n = i18next

function safeStorage(): Storage | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined
  } catch {
    return undefined
  }
}

const memoryFallback = new Map<string, string>()
const storage = safeStorage() ?? {
  getItem: (k: string) => memoryFallback.get(k) ?? null,
  setItem: (k: string, v: string) => void memoryFallback.set(k, v),
  removeItem: (k: string) => void memoryFallback.delete(k),
}

/** null — язык не выбран, берём системный. */
export const languageSetting = createSetting<Language | null>(
  storage,
  'kb.language',
  null,
  (v): v is Language | null => v === null || isLanguage(v),
)

export function initialLanguage(): Language {
  const saved = languageSetting.get()
  if (saved) return saved
  const langs = typeof navigator !== 'undefined' ? (navigator.languages ?? [navigator.language]) : []
  return detectLanguage(langs.filter(Boolean))
}

/** Язык документа — для переносов слов и скринридеров. */
function setDocumentLang(lng: string) {
  if (typeof document !== 'undefined') document.documentElement.lang = lng
}

export async function initI18n(lng: Language = initialLanguage()): Promise<void> {
  setDocumentLang(lng)
  if (i18next.isInitialized) {
    await i18next.changeLanguage(lng)
    return
  }
  await i18next.use(initReactI18next).init({
    resources: { ru: { translation: ru }, en: { translation: en } },
    lng,
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
    returnNull: false,
  })
}

export async function setLanguage(lng: Language): Promise<void> {
  languageSetting.set(lng)
  setDocumentLang(lng)
  await i18next.changeLanguage(lng)
}
