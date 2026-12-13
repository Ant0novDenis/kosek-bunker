import { create } from 'zustand'

export type Screen =
  | { name: 'home' }
  | { name: 'settings' }
  | { name: 'profile' }
  | { name: 'packs' }
  | { name: 'createLobby' }
  | { name: 'join' }
  | { name: 'lobby' }
  | { name: 'editor'; packId?: string }
  | { name: 'stub'; titleKey: string; stage: number }

interface NavState {
  screen: Screen
  go(screen: Screen): void
}

export const useNav = create<NavState>((set) => ({
  screen: { name: 'home' },
  go: (screen) => set({ screen }),
}))
