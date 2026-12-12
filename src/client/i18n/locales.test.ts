import { describe, expect, it } from 'vitest'
import ru from './locales/ru.json'
import en from './locales/en.json'

type Tree = { [k: string]: string | Tree }

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (typeof v === 'string') out.set(key, v)
    else for (const [kk, vv] of flatten(v, key)) out.set(kk, vv)
  }
  return out
}
const placeholders = (s: string) => [...s.matchAll(/\{\{\s*(\w+)\s*\}\}/g)].map((m) => m[1]).sort()

describe('словари ru/en', () => {
  const r = flatten(ru as Tree)
  const e = flatten(en as Tree)

  it('содержат одинаковый набор ключей', () => {
    const onlyRu = [...r.keys()].filter((k) => !e.has(k))
    const onlyEn = [...e.keys()].filter((k) => !r.has(k))
    expect({ onlyRu, onlyEn }).toEqual({ onlyRu: [], onlyEn: [] })
  })

  it('не содержат пустых строк', () => {
    const empty = [...r, ...e].filter(([, v]) => v.trim() === '').map(([k]) => k)
    expect(empty).toEqual([])
  })

  it('используют одинаковые подстановки {{…}}', () => {
    const mismatched = [...r.keys()]
      .filter((k) => e.has(k))
      .filter((k) => placeholders(r.get(k)!).join() !== placeholders(e.get(k)!).join())
    expect(mismatched).toEqual([])
  })
})
