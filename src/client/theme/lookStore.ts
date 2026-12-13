import { create } from 'zustand'

/**
 * Вид интерфейса этого устройства: «Убежище» (карточки) или «Классика» (тёмный, таблица игроков).
 * По умолчанию — «Классика».
 */
export const LOOKS = ['shelter', 'classic'] as const
export type Look = (typeof LOOKS)[number]

const KEY = 'kb.look'
export const DEFAULT_LOOK: Look = 'classic'

function load(): Look {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return LOOKS.includes(v as Look) ? (v as Look) : DEFAULT_LOOK
  } catch {
    return DEFAULT_LOOK
  }
}

function apply(look: Look) {
  if (typeof document !== 'undefined') document.documentElement.dataset['look'] = look
}

interface LookState {
  look: Look
  setLook(look: Look): void
}

export const useLook = create<LookState>((set) => ({
  look: load(),
  setLook(look) {
    set({ look })
    apply(look)
    try {
      localStorage.setItem(KEY, JSON.stringify(look))
    } catch {
      /* недоступно */
    }
  },
}))

/**
 * Первый запуск на устройстве (ни вида, ни темы ещё не выбирали): «Классика» вместе с её
 * оранжевой палитрой. Дальше — как выбрал человек.
 */
export function initLook(applyClassicPalette: () => void) {
  let fresh = false
  try {
    fresh = localStorage.getItem(KEY) === null && localStorage.getItem('kb.theme') === null
  } catch {
    /* недоступно */
  }
  if (fresh && DEFAULT_LOOK === 'classic') applyClassicPalette()
  apply(useLook.getState().look)
}
