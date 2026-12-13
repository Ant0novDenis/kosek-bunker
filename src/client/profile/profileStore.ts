import { create } from 'zustand'
import { isValidAvatar } from '@shared/avatar'

/** Декоративные темы оформления (только на этом устройстве). */
export const SKINS = ['none', 'dwarf', 'sakura', 'vault', 'forest'] as const
export type Skin = (typeof SKINS)[number]

export interface Profile {
  /** Виден всем в лобби и за столом. */
  avatar: string
  /** Фон приложения — только на этом устройстве. */
  background: string
  skin: Skin
}

const KEY = 'kb.profile'
const DEFAULT: Profile = { avatar: '', background: '', skin: 'none' }

function load(): Profile {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (!raw || typeof raw !== 'object') return { ...DEFAULT }
    const r = raw as Record<string, unknown>
    return {
      avatar: isValidAvatar(r['avatar']) ? r['avatar'] : '',
      background: typeof r['background'] === 'string' && r['background'].startsWith('data:image/') ? r['background'] : '',
      skin: SKINS.includes(r['skin'] as Skin) ? (r['skin'] as Skin) : 'none',
    }
  } catch {
    return { ...DEFAULT }
  }
}

function save(p: Profile): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
    return true
  } catch {
    return false // квота: фон слишком большой — держим в памяти до перезапуска
  }
}

interface ProfileState extends Profile {
  set(patch: Partial<Profile>): boolean
  reset(): void
}

export const useProfile = create<ProfileState>((setState, get) => ({
  ...load(),
  set(patch) {
    setState(patch)
    const { avatar, background, skin } = get()
    return save({ avatar, background, skin })
  },
  reset() {
    setState({ ...DEFAULT })
    try {
      localStorage.removeItem(KEY)
    } catch {
      /* недоступно */
    }
  },
}))
