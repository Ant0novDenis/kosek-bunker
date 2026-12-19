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

describe('веб-приложение для телефона', () => {
  it('манифест: название, тёмная тема, полноэкранный запуск, иконки 192 и 512', () => {
    const m = JSON.parse(readFileSync(file('src/client/public/manifest.webmanifest'), 'utf8')) as Record<string, unknown>
    expect(m).toMatchObject({ name: 'Kosek Бункер', short_name: 'Бункер', display: 'standalone', start_url: './', scope: './', background_color: '#121212', theme_color: '#121212', lang: 'ru' })
    const icons = m['icons'] as { src: string; sizes: string }[]
    expect(icons.map((i) => i.sizes)).toEqual(['192x192', '512x512', '512x512'])
    for (const i of icons) expect([i.src, existsSync(file(`src/client/public/${i.src}`))]).toEqual([i.src, true])
  })
  it('страница подключает манифест и режим «на весь экран» для iPhone', () => {
    const html = readFileSync(file('src/client/index.html'), 'utf8')
    expect(html).toContain('<link rel="manifest" href="./manifest.webmanifest" />')
    expect(html).toContain('<meta name="apple-mobile-web-app-capable" content="yes" />')
    expect(html).toContain('<meta name="apple-mobile-web-app-title" content="Бункер" />')
  })
})
