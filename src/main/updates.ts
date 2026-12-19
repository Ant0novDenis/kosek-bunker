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

/** Последний релиз на GitHub. Без интернета или без релизов — status: failed, без исключений. */
export async function checkForUpdate(opts: { current: string; fetch?: FetchLike; repo?: string; timeoutMs?: number }): Promise<UpdateCheckResult> {
  const doFetch = opts.fetch ?? fetch
  let res: Response
  try {
    res = await doFetch(`https://api.github.com/repos/${opts.repo ?? RELEASE_REPO}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'KosekBunker' },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8000),
    })
  } catch {
    return { status: 'failed', reason: 'offline' }
  }
  if (res.status === 404) return { status: 'failed', reason: 'noReleases' }
  if (res.status === 403 || res.status === 429) return { status: 'failed', reason: 'rateLimited' }
  if (!res.ok) return { status: 'failed', reason: 'badResponse' }
  let body: unknown
  try {
    body = await res.json()
  } catch {
    return { status: 'failed', reason: 'badResponse' }
  }
  const b = body as { tag_name?: unknown; html_url?: unknown; body?: unknown }
  if (typeof b.tag_name !== 'string' || typeof b.html_url !== 'string') return { status: 'failed', reason: 'badResponse' }
  const latest = b.tag_name.replace(/^v/, '')
  if (compareVersions(latest, opts.current) <= 0) return { status: 'upToDate', current: opts.current }
  return { status: 'available', current: opts.current, latest, notes: typeof b.body === 'string' ? b.body : '', url: b.html_url }
}
