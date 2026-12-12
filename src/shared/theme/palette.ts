/** Цвета, которые задаёт пользователь (2–4): фон и акцент обязательны. */
export interface ThemeInput {
  bg: string
  accent: string
  surface?: string
  text?: string
}

/** Полная палитра — значения CSS-переменных интерфейса. */
export interface Palette {
  bg: string
  surface: string
  text: string
  muted: string
  accent: string
  accentText: string
  border: string
  error: string
  warning: string
  success: string
  dark: boolean
}

export interface ContrastWarning {
  pair: 'text/bg' | 'text/surface' | 'accentText/accent' | 'muted/bg'
  ratio: number
}

export const isHexColor = (s: string) => /^#[0-9a-f]{6}$/i.test(s)

const rgb = (hex: string): [number, number, number] => {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const toHex = (c: [number, number, number]) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('')

/** Относительная яркость по WCAG 2.x. */
export function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** Контраст двух цветов (1–21). */
export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

/** Смешать цвета: t=0 → a, t=1 → b. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a)
  const y = rgb(b)
  return toHex([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * t) as [number, number, number])
}

/** Из 2–4 цветов — полная палитра; недостающие оттенки выводятся автоматически. */
export function derivePalette(input: ThemeInput): Palette {
  const bg = input.bg.toLowerCase()
  const accent = input.accent.toLowerCase()
  const dark = luminance(bg) < 0.18
  const surface = input.surface?.toLowerCase() ?? (dark ? mix(bg, '#ffffff', 0.06) : mix(bg, '#ffffff', 0.65))
  let text = input.text?.toLowerCase()
  if (!text) {
    text = dark ? '#ecebe8' : '#1f1d1a'
    if (contrast(text, bg) < 7) text = dark ? '#ffffff' : '#000000'
  }
  let t = 0.38
  let muted = mix(text, bg, t)
  while (contrast(muted, bg) < 3.2 && t > 0) {
    t -= 0.04
    muted = mix(text, bg, Math.max(0, t))
  }
  const accentText = contrast('#ffffff', accent) >= contrast('#141414', accent) ? '#ffffff' : '#141414'
  return {
    bg,
    surface,
    text,
    muted,
    accent,
    accentText,
    border: mix(bg, text, dark ? 0.18 : 0.16),
    error: dark ? '#f2b8b5' : '#b3261e',
    warning: dark ? '#e3b341' : '#9a6700',
    success: dark ? '#7ee787' : '#2e7d32',
    dark,
  }
}

/** Пары с контрастом ниже WCAG AA (4.5:1 для текста, 3:1 для приглушённого). */
export function contrastWarnings(p: Palette): ContrastWarning[] {
  const checks: [ContrastWarning['pair'], string, string, number][] = [
    ['text/bg', p.text, p.bg, 4.5],
    ['text/surface', p.text, p.surface, 4.5],
    ['accentText/accent', p.accentText, p.accent, 4.5],
    ['muted/bg', p.muted, p.bg, 3],
  ]
  return checks
    .map(([pair, a, b, min]) => ({ pair, ratio: Math.round(contrast(a, b) * 100) / 100, min }))
    .filter((c) => c.ratio < c.min)
    .map(({ pair, ratio }) => ({ pair, ratio }))
}
