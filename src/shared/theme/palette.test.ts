import { describe, expect, it } from 'vitest'
import { contrast, contrastWarnings, derivePalette, isHexColor, luminance, mix } from './palette'

describe('palette', () => {
  it('яркость и контраст по WCAG', () => {
    expect(luminance('#000000')).toBe(0)
    expect(luminance('#ffffff')).toBe(1)
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5)
    expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 1)
    expect(contrast('#ffffff', '#777777')).toBeCloseTo(contrast('#777777', '#ffffff'), 10)
  })

  it('mix', () => {
    expect(mix('#000000', '#ffffff', 0)).toBe('#000000')
    expect(mix('#000000', '#ffffff', 1)).toBe('#ffffff')
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080')
  })

  it('isHexColor', () => {
    expect(isHexColor('#a1B2c3')).toBe(true)
    expect(isHexColor('a1b2c3')).toBe(false)
    expect(isHexColor('#abc')).toBe(false)
  })

  it('из двух цветов (тёмный фон + акцент) выводит читаемую палитру', () => {
    const p = derivePalette({ bg: '#121417', accent: '#e0763f' })
    expect(p.dark).toBe(true)
    expect(p.surface).not.toBe(p.bg)
    expect(contrast(p.text, p.bg)).toBeGreaterThanOrEqual(7)
    expect(contrast(p.accentText, p.accent)).toBeGreaterThanOrEqual(4.5)
    expect(contrast(p.muted, p.bg)).toBeGreaterThanOrEqual(3)
    expect(contrastWarnings(p)).toEqual([])
    for (const v of [p.bg, p.surface, p.text, p.muted, p.accent, p.accentText, p.border, p.error, p.warning, p.success]) expect(isHexColor(v)).toBe(true)
  })

  it('светлый фон → светлая тема с тёмным текстом', () => {
    const p = derivePalette({ bg: '#f4f1ea', accent: '#b5532a' })
    expect(p.dark).toBe(false)
    expect(luminance(p.text)).toBeLessThan(0.1)
    expect(contrastWarnings(p)).toEqual([])
  })

  it('заданные поверхность и текст используются как есть', () => {
    const p = derivePalette({ bg: '#000000', accent: '#ff0000', surface: '#111111', text: '#eeeeee' })
    expect(p.surface).toBe('#111111')
    expect(p.text).toBe('#eeeeee')
  })

  it('плохой контраст выдаёт предупреждение с числом', () => {
    const p = derivePalette({ bg: '#777777', accent: '#888888', text: '#808080' })
    const w = contrastWarnings(p)
    expect(w.map((x) => x.pair)).toContain('text/bg')
    expect(w.find((x) => x.pair === 'text/bg')!.ratio).toBeLessThan(4.5)
  })
})
