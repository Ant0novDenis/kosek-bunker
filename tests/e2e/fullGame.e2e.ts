import { mkdtempSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { _electron as electron, type ElectronApplication, type Page } from 'playwright-core'
import { startBot, type Bot } from './bots'

const root = resolve(import.meta.dirname, '../..')
let app: ElectronApplication
let page: Page
let userData: string
const bots: Bot[] = []

async function freePort(): Promise<number> {
  const s = createServer().listen(0, '0.0.0.0')
  await new Promise((r) => s.once('listening', r))
  const port = (s.address() as { port: number }).port
  await new Promise((r) => s.close(r))
  return port
}

beforeAll(async () => {
  userData = mkdtempSync(join(tmpdir(), 'kb-e2e-'))
  const electronPath = (await import('electron')).default as unknown as string
  app = await electron.launch({ executablePath: electronPath, args: [root], cwd: root, env: { ...process.env, KB_USER_DATA: userData } })
  page = await app.firstWindow()
})

afterAll(async () => {
  for (const b of bots) b.close()
  await app?.close()
  rmSync(userData, { recursive: true, force: true })
})

/** Нажать первую видимую кнопку с текстом, если она есть и активна. */
async function tap(p: Page, text: string): Promise<boolean> {
  const btn = p.getByRole('button', { name: text, exact: true }).first()
  if ((await btn.count()) === 0 || !(await btn.isVisible()) || !(await btn.isEnabled())) return false
  await btn.click()
  return true
}

describe('полная партия', () => {
  it('хост в окне приложения + 3 бота доигрывают до конца', async () => {
    const port = await freePort()
    await page.getByRole('button', { name: 'Создать лобби' }).click()
    await page.getByLabel('Название лобби').fill('E2E')
    await page.getByLabel('Порт').fill(String(port))
    await page.getByRole('button', { name: 'Создать', exact: true }).click()
    await page.getByLabel('Ваш ник').fill('Хост')
    await page.getByRole('button', { name: 'Войти' }).click()
    await page.getByText('Игроки (1/16)').waitFor()

    for (const name of ['Бот 1', 'Бот 2', 'Бот 3']) bots.push(await startBot(`ws://127.0.0.1:${port}/ws`, name))
    await page.getByText('Игроки (4/16)').waitFor()
    await page.getByRole('button', { name: 'Начать партию' }).click()
    await page.getByText('Вступление').first().waitFor()

    // Хост — и игрок, и управляет фазами: жмёт то, что доступно, пока партия не кончится.
    let playedAction = false
    let sawFinal = false
    const deadline = Date.now() + 120_000
    while (Date.now() < deadline) {
      if (await page.getByText(/^В бункер попали:/).isVisible().catch(() => false)) break
      const acted =
        (await tap(page, 'Открыть')) ||
        (await tap(page, 'Закончить ход')) ||
        (await tap(page, 'Закончить речь')) ||
        (await (async () => {
          const vote = page.locator('.vote-grid .vote-btn:not(.on)').first()
          const hasMine = (await page.locator('.vote-grid .vote-btn.on').count()) > 0
          if (!hasMine && (await vote.count()) > 0) {
            await vote.click()
            return true
          }
          return false
        })()) ||
        (await (async () => {
          // Сыграть первую доступную карту действия (с целью — первую в списке).
          const card = page.locator('.action-card:not(.used)').first()
          if ((await card.count()) === 0) return false
          const select = card.locator('select')
          if ((await select.count()) > 0) {
            const options = await select.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean))
            if (options.length) await select.selectOption(options[0]!)
          }
          const btn = card.getByRole('button', { name: 'Применить' })
          if (!(await btn.isEnabled())) return false
          await btn.click()
          playedAction = true
          return true
        })()) ||
        (await tap(page, 'Начать раунд')) ||
        (await tap(page, 'К голосованию')) ||
        (await tap(page, 'Дальше')) ||
        (await (async () => {
          if (await page.getByText('Финал: справятся ли выжившие?').isVisible().catch(() => false)) sawFinal = true
          return tap(page, 'К итогам')
        })())
      await page.waitForTimeout(acted ? 150 : 300)
    }
    const survivors = await page.getByText(/^В бункер попали:/).textContent()
    expect(survivors).toBeTruthy()
    expect(survivors!.replace('В бункер попали: ', '').split(', ').length).toBeGreaterThanOrEqual(1)
    expect(sawFinal).toBe(true)
    expect(playedAction).toBe(true)
    const botView = bots[0]!.view()!
    expect(botView.phase).toBe('ended')
    expect(botView.players.every((p) => p.cards.every((c) => c.card))).toBe(true)
  })
})
