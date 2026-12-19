import { describe, expect, it, vi } from 'vitest'
import { checkForUpdate, compareVersions, RELEASE_REPO } from './updates'

const okFetch = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } }))

describe('сравнение версий', () => {
  it('по числам, а не по строкам; v-префикс и хвосты игнорируются', () => {
    expect(compareVersions('0.10.0', '0.9.5')).toBeGreaterThan(0)
    expect(compareVersions('v1.0.0', '1.0.0')).toBe(0)
    expect(compareVersions('1.2.0', '1.10.0')).toBeLessThan(0)
    expect(compareVersions('1.0.0-beta.1', '1.0.0')).toBe(0)
  })
})

describe('проверка обновлений', () => {
  it('есть новая версия: номер, список изменений, ссылка на страницу релиза', async () => {
    const fetch = okFetch({ tag_name: 'v1.0.0', html_url: 'https://github.com/x/y/releases/tag/v1.0.0', body: '- новое' })
    const r = await checkForUpdate({ current: '0.9.5', fetch })
    expect(r).toEqual({ status: 'available', current: '0.9.5', latest: '1.0.0', notes: '- новое', url: 'https://github.com/x/y/releases/tag/v1.0.0' })
    expect(fetch).toHaveBeenCalledWith(`https://api.github.com/repos/${RELEASE_REPO}/releases/latest`, expect.objectContaining({ headers: expect.objectContaining({ Accept: 'application/vnd.github+json' }) }))
  })

  it('та же или старая версия — обновлений нет', async () => {
    expect(await checkForUpdate({ current: '1.0.0', fetch: okFetch({ tag_name: 'v1.0.0', html_url: 'u', body: '' }) })).toEqual({ status: 'upToDate', current: '1.0.0' })
  })

  it('без интернета, без релизов или с мусором в ответе — «не удалось проверить», без исключений', async () => {
    const offline = vi.fn(async () => {
      throw new TypeError('fetch failed')
    })
    expect(await checkForUpdate({ current: '0.9.5', fetch: offline })).toEqual({ status: 'failed', reason: 'offline' })
    expect(await checkForUpdate({ current: '0.9.5', fetch: okFetch({ message: 'Not Found' }, 404) })).toEqual({ status: 'failed', reason: 'noReleases' })
    expect(await checkForUpdate({ current: '0.9.5', fetch: okFetch({ nope: 1 }) })).toEqual({ status: 'failed', reason: 'badResponse' })
    expect(await checkForUpdate({ current: '0.9.5', fetch: okFetch({ message: 'API rate limit exceeded' }, 403) })).toEqual({ status: 'failed', reason: 'rateLimited' })
    expect(await checkForUpdate({ current: '0.9.5', fetch: okFetch({}, 429) })).toEqual({ status: 'failed', reason: 'rateLimited' })
  })
})
