import type { UpdateCheckResult } from '@shared/ipc'

/** Репозиторий с релизами. Уточняется при публикации на GitHub. */
export const RELEASE_REPO = 'Ant0novDenis/kosek-bunker'

/** Сравнение версий x.y.z по числам; префикс v и хвост после «-» не учитываются. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.replace(/^v/, '').split('-')[0]!.split('.').map((n) => Number(n) || 0)
  const pa = parts(a)
  const pb = parts(b)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d !== 0) return d
  }
  return 0
}

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>

/**
 * Разбор latest.yml (electron-builder): строка `version:` и необязательный блок `releaseNotes: |`.
 * Полный YAML не нужен — файл пишет сборщик, формат стабилен.
 */
export function parseLatestYml(text: string): { version: string; notes?: string } | undefined {
  const v = /^version:\s*['"]?([0-9][0-9A-Za-z.+-]*)['"]?\s*$/m.exec(text)
  if (!v) return undefined
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex((l) => /^releaseNotes:\s*[|>]-?\s*$/.test(l))
  if (start < 0) return { version: v[1]! }
  const body: string[] = []
  for (const l of lines.slice(start + 1)) {
    if (l !== '' && !l.startsWith('  ')) break
    body.push(l.slice(2))
  }
  const notes = body.join('\n').trim()
  return notes ? { version: v[1]!, notes } : { version: v[1]! }
}

/**
 * Последний релиз: файл latest.yml со страницы последнего релиза на GitHub. API GitHub не
 * используется — его лимит для запросов без входа легко исчерпать (общий адрес за VPN).
 * Без интернета или без релизов — status: failed, без исключений.
 */
export async function checkForUpdate(opts: { current: string; fetch?: FetchLike; repo?: string; timeoutMs?: number }): Promise<UpdateCheckResult> {
  const doFetch = opts.fetch ?? fetch
  const repo = opts.repo ?? RELEASE_REPO
  let res: Response
  try {
    res = await doFetch(`https://github.com/${repo}/releases/latest/download/latest.yml`, {
      redirect: 'follow',
      headers: { 'User-Agent': 'KosekBunker' },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
    })
  } catch {
    return { status: 'failed', reason: 'offline' }
  }
  if (res.status === 404) return { status: 'failed', reason: 'noReleases' }
  if (res.status === 403 || res.status === 429) return { status: 'failed', reason: 'rateLimited' }
  if (!res.ok) return { status: 'failed', reason: 'badResponse' }
  let parsed: ReturnType<typeof parseLatestYml>
  try {
    parsed = parseLatestYml(await res.text())
  } catch {
    return { status: 'failed', reason: 'badResponse' }
  }
  if (!parsed) return { status: 'failed', reason: 'badResponse' }
  const latest = parsed.version
  if (compareVersions(latest, opts.current) <= 0) return { status: 'upToDate', current: opts.current }
  return { status: 'available', current: opts.current, latest, notes: parsed.notes ?? '', url: `https://github.com/${repo}/releases/tag/v${latest}` }
}
