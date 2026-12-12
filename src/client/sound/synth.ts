import type { SoundId } from './soundEvents'

/** Короткие синтезированные звуки (без аудиофайлов). */
const NOTES: Record<SoundId, [freq: number, start: number, dur: number][]> = {
  yourTurn: [[660, 0, 0.12], [880, 0.14, 0.18]],
  voting: [[523, 0, 0.1], [523, 0.15, 0.1], [784, 0.3, 0.2]],
  exile: [[392, 0, 0.2], [262, 0.22, 0.35]],
  gameEnd: [[523, 0, 0.15], [659, 0.16, 0.15], [784, 0.32, 0.3]],
  timerEnd: [[440, 0, 0.08], [440, 0.12, 0.08], [440, 0.24, 0.08]],
}

let ctx: AudioContext | undefined

export function playSound(id: SoundId, volume: number) {
  if (volume <= 0 || typeof AudioContext === 'undefined') return
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    const t0 = ctx.currentTime + 0.01
    for (const [freq, start, dur] of NOTES[id]) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, t0 + start)
      gain.gain.linearRampToValueAtTime(0.25 * volume, t0 + start + 0.01)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t0 + start)
      osc.stop(t0 + start + dur + 0.02)
    }
  } catch {
    // Звук — не критично (например, браузер запретил автозапуск аудио).
  }
}
