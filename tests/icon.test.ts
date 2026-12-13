import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const root = new URL('..', import.meta.url)
const file = (p: string) => new URL(p, root)

/** Размеры кадров в ICO-файле (заголовок ICONDIR + записи ICONDIRENTRY). */
function icoSizes(buf: Buffer): number[] {
  const n = buf.readUInt16LE(4)
  return Array.from({ length: n }, (_, i) => buf[6 + i * 16] || 256).sort((a, b) => a - b)
}

describe('иконка приложения', () => {
  it('исходник SVG и готовые файлы на месте', () => {
    for (const p of ['build/icon.svg', 'build/icon.png', 'build/icon.ico', 'src/client/public/favicon.png', 'src/client/public/apple-touch-icon.png']) {
      expect([p, existsSync(file(p))]).toEqual([p, true])
    }
  })

  it('ICO содержит размеры от 16 до 256', () => {
    expect(icoSizes(readFileSync(file('build/icon.ico')))).toEqual([16, 24, 32, 48, 64, 128, 256])
  })

  it('exe, окно и браузер используют иконку', () => {
    expect(readFileSync(file('electron-builder.yml'), 'utf8')).toMatch(/^\s+icon: build\/icon\.ico$/m)
    expect(readFileSync(file('src/main/index.ts'), 'utf8')).toMatch(/icon: /)
    const html = readFileSync(file('src/client/index.html'), 'utf8')
    expect(html).toContain('<link rel="icon" type="image/png" href="./favicon.png" />')
    expect(html).toContain('<link rel="apple-touch-icon" href="./apple-touch-icon.png" />')
  })
})
