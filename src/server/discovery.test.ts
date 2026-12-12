import { afterEach, describe, expect, it } from 'vitest'
import { createLogger } from '@shared/log/logger'
import { decodeAnnouncement, DiscoveryList, encodeAnnouncement, startAnnouncer, startListener, type Announcement } from './discovery'

const log = createLogger({ sink: { write: () => {} }, module: 't' })
const ann: Announcement = { name: 'Лобби Kosek', port: 47800, players: 5, phase: 'lobby', protocol: 1, appVersion: '0.3.0' }
const cleanups: (() => Promise<void>)[] = []
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!()
})

describe('кодирование объявлений', () => {
  it('круговой тест', () => {
    expect(decodeAnnouncement(encodeAnnouncement(ann))).toEqual(ann)
  })
  it('чужие пакеты и мусор отбрасываются', () => {
    const enc = new TextEncoder()
    expect(decodeAnnouncement(enc.encode('hello'))).toBeUndefined()
    expect(decodeAnnouncement(enc.encode(JSON.stringify({ app: 'other', ...ann })))).toBeUndefined()
    expect(decodeAnnouncement(enc.encode(JSON.stringify({ app: 'kosek-bunker', v: 1, ...ann, port: 'x' })))).toBeUndefined()
    expect(decodeAnnouncement(new Uint8Array(5000))).toBeUndefined()
  })
  it('пакет не больше 1 КБ даже с длинным именем', () => {
    expect(encodeAnnouncement({ ...ann, name: 'Я'.repeat(500) }).length).toBeLessThanOrEqual(1024)
  })
})

describe('DiscoveryList', () => {
  it('обновляет записи и убирает устаревшие', () => {
    const d = new DiscoveryList(4000)
    d.update('192.168.1.5', ann, 1000)
    d.update('192.168.1.5', { ...ann, players: 6 }, 2000)
    d.update('192.168.1.9', { ...ann, name: 'Другое' }, 3000)
    expect(d.list(3000).map((x) => [x.address, x.players])).toEqual([
      ['192.168.1.5', 6],
      ['192.168.1.9', 5],
    ])
    expect(d.list(6500).map((x) => x.address)).toEqual(['192.168.1.9'])
  })
  it('разные порты на одном адресе — разные лобби', () => {
    const d = new DiscoveryList()
    d.update('10.0.0.1', ann, 0)
    d.update('10.0.0.1', { ...ann, port: 47900 }, 0)
    expect(d.list(0)).toHaveLength(2)
  })
})

describe('UDP', () => {
  it('объявление доходит до слушателя', async () => {
    const got: [string, Announcement][] = []
    const listener = await startListener({ port: 0, onAnnouncement: (from, a) => got.push([from, a]), log })
    cleanups.push(() => listener.stop())
    const announcer = await startAnnouncer({ info: () => ann, targets: () => ['127.0.0.1'], port: listener.port, intervalMs: 20, log })
    cleanups.push(() => announcer.stop())
    for (let i = 0; i < 50 && got.length === 0; i++) await new Promise((r) => setTimeout(r, 20))
    expect(got[0]).toEqual(['127.0.0.1', ann])
  })
})
