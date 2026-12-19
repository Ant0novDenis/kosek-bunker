import { describe, expect, it, vi } from 'vitest'
import { checkForUpdate, compareVersions, parseLatestYml, RELEASE_REPO } from './updates'

const yml = (version: string, notes?: string) =>
  `version: ${version}\nfiles:\n  - url: KosekBunker-${version}-setup.exe\n    size: 1\npath: KosekBunker-${version}-setup.exe\n` +
  (notes ? `releaseNotes: |\n${notes.split('\n').map((l) => '  ' + l).join('\n')}\n` : '')
const respond = (body: string, status = 200) => vi.fn(async () => new Response(body, { status }))

describe('сравнение версий', () => {
  it('по числам, а не по строкам; v-префикс и хвосты игнорируются', () => {
    expect(compareVersions('0.10.0', '0.9.5')).toBeGreaterThan(0)
    expect(compareVersions('v1.0.0', '1.0.0')).toBe(0)
    expect(compareVersions('1.2.0', '1.10.0')).toBeLessThan(0)
    expect(compareVersions('1.0.0-beta.1', '1.0.0')).toBe(0)
  })
})

describe('latest.yml', () => {
  it('версия и необязательные заметки', () => {
    expect(parseLatestYml(yml('1.0.0'))).toEqual({ version: '1.0.0' })
    expect(parseLatestYml(yml('1.0.0', '- новое\n- ещё'))).toEqual({ version: '1.0.0', notes: '- новое\n- ещё' })
    expect(parseLatestYml("version: '1.2.3'\n")).toEqual({ version: '1.2.3' })
    expect(parseLatestYml('<html>нет</html>')).toBeUndefined()
  })
})

describe('проверка обновлений (файл релиза, без API GitHub)', () => {
  it('есть новая версия: номер, заметки, ссылка на страницу релиза', async () => {
    const fetch = respond(yml('1.0.0', '- новое'))
    const r = await checkForUpdate({ current: '0.9.5', fetch })
    expect(r).toEqual({ status: 'available', current: '0.9.5', latest: '1.0.0', notes: '- новое', url: `https://github.com/${RELEASE_REPO}/releases/tag/v1.0.0` })
    expect(fetch).toHaveBeenCalledWith(`https://github.com/${RELEASE_REPO}/releases/latest/download/latest.yml`, expect.objectContaining({ redirect: 'follow' }))
  })

  it('та же или старая версия — обновлений нет', async () => {
    expect(await checkForUpdate({ current: '1.0.0', fetch: respond(yml('1.0.0')) })).toEqual({ status: 'upToDate', current: '1.0.0' })
  })

  it('без интернета, без релизов, ограничение или мусор — «не удалось проверить», без исключений', async () => {
    const offline = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    expect(await checkForUpdate({ current: '0.9.5', fetch: offline })).toEqual({ status: 'failed', reason: 'offline' })
    expect(await checkForUpdate({ current: '0.9.5', fetch: respond('Not Found', 404) })).toEqual({ status: 'failed', reason: 'noReleases' })
    expect(await checkForUpdate({ current: '0.9.5', fetch: respond('', 429) })).toEqual({ status: 'failed', reason: 'rateLimited' })
    expect(await checkForUpdate({ current: '0.9.5', fetch: respond('<html/>') })).toEqual({ status: 'failed', reason: 'badResponse' })
  })
})
