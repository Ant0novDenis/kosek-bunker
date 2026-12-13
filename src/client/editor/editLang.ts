import { createContext, useContext } from 'react'

/** Язык, тексты на котором сейчас правятся в редакторе (остальные языки пака скрыты). */
export const EditLangContext = createContext<string>('ru')
export const useEditLang = () => useContext(EditLangContext)
