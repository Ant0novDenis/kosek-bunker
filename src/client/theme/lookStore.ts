import { create } from 'zustand'

/** Вид интерфейса этого устройства: «Убежище» (карточки) или «Классика» (тёмный, таблица игроков). */
export const LOOKS = ['shelter', 'classic'] as const
export type Look = (typeof LOOKS)[number]

const KEY = 'kb.look'

function load(): Look {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    return LOOKS.includes(v as Look) ? (v as Look) : 'shelter'
  } catch {
    return 'shelter'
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

export function initLook() {
  apply(useLook.getState().look)
}
