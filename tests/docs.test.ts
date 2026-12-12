import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { importPackXml } from '../src/core/pack/xml/importXml'

describe('документация', () => {
  it('пример из docs/pack-xml.md импортируется без ошибок', () => {
    const md = readFileSync(new URL('../docs/pack-xml.md', import.meta.url), 'utf8')
    const xml = /```xml\n([\s\S]*?)```/.exec(md)?.[1]
    expect(xml).toBeDefined()
    const r = importPackXml(xml!)
    expect(r.issues.filter((i) => i.severity === 'error')).toEqual([])
    expect(r.pack?.categories.map((c) => c.id)).toEqual(['biology', 'health'])
  })
})
