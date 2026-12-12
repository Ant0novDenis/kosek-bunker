import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PROTOCOL_VERSION, type ServerMessage } from '@shared/protocol'
import { GameConnection, type ConnStatus, type WebSocketLike } from './connection'

class FakeWS implements WebSocketLike {
  static all: FakeWS[] = []
  readyState = 0
  sent: unknown[] = []
  onopen: WebSocketLike['onopen'] = null
  onclose: WebSocketLike['onclose'] = null
  onmessage: WebSocketLike['onmessage'] = null
  onerror: WebSocketLike['onerror'] = null
  constructor(readonly url: string) {
    FakeWS.all.push(this)
  }
  send(d: string) {
    this.sent.push(JSON.parse(d))
  }
  close(code = 1000) {
    if (this.readyState === 3) return
    this.readyState = 3
    this.onclose?.({ code })
  }
  // помощники теста
  open() {
    this.readyState = 1
    this.onopen?.({})
  }
  serverSays(m: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(m) })
  }
  drop(code = 1006) {
    this.readyState = 3
    this.onclose?.({ code })
  }
}
const last = () => FakeWS.all.at(-1)!

let statuses: [ConnStatus, unknown][]
let msgs: ServerMessage[]
let token: string | undefined
function make(extra = {}) {
  return new GameConnection({
    url: 'ws://h:1/ws',
    hello: () => ({ type: 'hello', protocol: PROTOCOL_VERSION, ...(token ? { token } : {}) }),
    onMessage: (m) => msgs.push(m),
    onStatus: (s, info) => statuses.push([s, info]),
    createSocket: (u) => new FakeWS(u),
    now: () => Date.now(),
    ...extra,
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  FakeWS.all = []
  statuses = []
  msgs = []
  token = undefined
})
afterEach(() => vi.useRealTimers())

describe('GameConnection', () => {
  it('при открытии шлёт hello с актуальным токеном', () => {
    const c = make()
    c.connect()
    expect(statuses.map((s) => s[0])).toEqual(['connecting'])
    token = 'T1'
    last().open()
    expect(last().sent[0]).toEqual({ type: 'hello', protocol: PROTOCOL_VERSION, token: 'T1' })
    expect(statuses.at(-1)![0]).toBe('open')
  })

  it('передаёт сообщения сервера; мусор игнорирует', () => {
    const c = make()
    c.connect()
    last().open()
    last().serverSays({ type: 'pong', serverNow: 5 })
    last().onmessage?.({ data: '{oops' })
    expect(msgs).toEqual([{ type: 'pong', serverNow: 5 }])
  })

  it('send возвращает false, пока нет соединения', () => {
    const c = make()
    c.connect()
    expect(c.send({ type: 'ping' })).toBe(false)
    last().open()
    expect(c.send({ type: 'ping' })).toBe(true)
  })

  it('обрыв → переподключение с паузами 1, 2, 4, 8, 10, 10 с', () => {
    const c = make()
    c.connect()
    last().open()
    const delays: unknown[] = []
    for (let i = 0; i < 6; i++) {
      last().drop()
      const info = statuses.at(-1)![1] as { retryInMs: number }
      expect(statuses.at(-1)![0]).toBe('reconnecting')
      delays.push(info.retryInMs)
      vi.advanceTimersByTime(info.retryInMs)
    }
    expect(delays).toEqual([1000, 2000, 4000, 8000, 10000, 10000])
    expect(FakeWS.all).toHaveLength(7)
  })

  it('после успешного подключения паузы сбрасываются', () => {
    const c = make()
    c.connect()
    last().drop()
    vi.advanceTimersByTime(1000)
    last().drop()
    vi.advanceTimersByTime(2000)
    last().open()
    last().drop()
    expect((statuses.at(-1)![1] as { retryInMs: number }).retryInMs).toBe(1000)
  })

  it('через 15 минут попыток — failed', () => {
    const c = make()
    c.connect()
    for (let i = 0; i < 200 && statuses.at(-1)![0] !== 'failed'; i++) {
      last().drop()
      const info = statuses.at(-1)![1] as { retryInMs?: number }
      if (info?.retryInMs) vi.advanceTimersByTime(info.retryInMs)
    }
    expect(statuses.at(-1)![0]).toBe('failed')
  })

  it('коды «кикнут», «другая версия», «вытеснен» — без переподключения', () => {
    for (const [code, reason] of [
      [4001, 'kicked'],
      [4000, 'protocol'],
      [4002, 'replaced'],
    ] as const) {
      const c = make()
      c.connect()
      last().open()
      const before = FakeWS.all.length
      last().drop(code)
      expect(statuses.at(-1)).toEqual(['closed', { reason }])
      vi.advanceTimersByTime(60_000)
      expect(FakeWS.all.length).toBe(before)
    }
  })

  it('пульс: ping каждые 5 с; нет ответов 15 с — переподключение', () => {
    const c = make()
    c.connect()
    last().open()
    vi.advanceTimersByTime(5000)
    expect(last().sent).toContainEqual({ type: 'ping' })
    const ws = last()
    vi.advanceTimersByTime(15_000)
    expect(ws.readyState).toBe(3)
    expect(statuses.some((s) => s[0] === 'reconnecting')).toBe(true)
  })

  it('пока сервер отвечает, соединение живо', () => {
    const c = make()
    c.connect()
    last().open()
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(5000)
      last().serverSays({ type: 'pong', serverNow: i })
    }
    expect(FakeWS.all).toHaveLength(1)
  })

  it('соединение, которое не открывается 5 с, бросается и повторяется', () => {
    const c = make()
    c.connect()
    const hung = last()
    vi.advanceTimersByTime(5000)
    expect(hung.readyState).toBe(3)
    expect(statuses.at(-1)![0]).toBe('reconnecting')
    vi.advanceTimersByTime(1000)
    expect(FakeWS.all).toHaveLength(2)
    last().open()
    vi.advanceTimersByTime(10_000)
    expect(last().readyState).toBe(1)
  })

  it('close() закрывает без переподключения', () => {
    const c = make()
    c.connect()
    last().open()
    c.close()
    expect(statuses.at(-1)).toEqual(['closed', { reason: 'user' }])
    vi.advanceTimersByTime(60_000)
    expect(FakeWS.all).toHaveLength(1)
  })
})
