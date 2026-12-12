import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import type { GameView } from '@core/game/view'
import { createSetting, type StorageLike } from '../storage/localSettings'
import { soundEvents } from './soundEvents'
import { playSound } from './synth'

function storage(): StorageLike {
  try {
    if (typeof localStorage !== 'undefined') return localStorage
  } catch {
    /* недоступно */
  }
  const mem = new Map<string, string>()
  return { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) }
}

interface SoundPrefs {
  enabled: boolean
  volume: number
}
const isPrefs = (v: unknown): v is SoundPrefs =>
  typeof v === 'object' && v !== null && typeof (v as SoundPrefs).enabled === 'boolean' && typeof (v as SoundPrefs).volume === 'number'
const setting = createSetting<SoundPrefs>(storage(), 'kb.sound', { enabled: true, volume: 0.7 }, isPrefs)

export const useSound = create<SoundPrefs & { set(p: Partial<SoundPrefs>): void }>((set, get) => ({
  ...setting.get(),
  set: (p) => {
    const next = { enabled: get().enabled, volume: get().volume, ...p }
    setting.set(next)
    set(next)
  },
}))

export function play(id: Parameters<typeof playSound>[0]) {
  const { enabled, volume } = useSound.getState()
  if (enabled) playSound(id, volume)
}

/** Играет звуки при смене состояния партии. */
export function useGameSounds(view: GameView | undefined, myId: string | undefined) {
  const prev = useRef<GameView | undefined>(undefined)
  useEffect(() => {
    if (!view) return
    for (const id of soundEvents(prev.current, view, myId)) play(id)
    prev.current = view
  }, [view, myId])
}
