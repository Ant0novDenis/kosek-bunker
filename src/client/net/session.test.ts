import { beforeEach, describe, expect, it } from 'vitest'
import { PROTOCOL_VERSION, type ServerMessage } from '@shared/protocol'
import type { StorageLike } from '../storage/localSettings'
import type { WebSocketLike } from './connection'
import { createSessionStore, tokenKey } from './session'

class WS implements WebSocketLike {
  static last: WS
  readyState = 0
  sent: unknown[] = []
  onopen: WebSocketLike['onopen'] = null
  onclose: WebSocketLike['onclose'] = null
  onmessage: WebSocketLike['onmessage'] = null
  onerror: WebSocketLike['onerror'] = null
  constructor(readonly url: string) {
    WS.last = this
  }
  send(d: string) {
    this.sent.push(JSON.parse(d))
  }
  close(code = 1000) {
    this.readyState = 3
    this.onclose?.({ code })
  }
  open() {
    this.readyState = 1
    this.onopen?.({})
  }
  say(m: ServerMessage) {
    this.onmessage?.({ data: JSON.stringify(m) })
  }
}

let data: Record<string, string>
const storage: StorageLike = {
  getItem: (k) => data[k] ?? null,
  setItem: (k, v) => void (data[k] = v),
  removeItem: (k) => void delete data[k],
}
const now = 10_000
const store = () => createSessionStore({ storage, createSocket: (u) => new WS(u), now: () => now })
const lobby = { name: 'L', phase: 'lobby', members: [], settings: {}, packs: [], canStart: { ok: true } } as never

beforeEach(() => {
  data = {}
})

describe('session', () => {
  it('ключ токена — адрес и порт хоста', () => {
    expect(tokenKey('ws://192.168.1.5:47800/ws')).toBe('kb.token.192.168.1.5:47800')
  })

  it('hello содержит сохранённый токен, ключ хоста и признак экрана', () => {
    data['kb.token.h:1'] = 'SAVED'
    const s = store()
    s.getState().connect('ws://h:1/ws', { hostKey: 'K' })
    WS.last.open()
    expect(WS.last.sent[0]).toEqual({ type: 'hello', protocol: PROTOCOL_VERSION, token: 'SAVED', hostKey: 'K' })
    expect(s.getState().isHostWindow).toBe(true)
    const scr = store()
    scr.getState().connect('ws://h:1/ws', { screen: true })
    WS.last.open()
    expect(WS.last.sent[0]).toMatchObject({ screen: true })
    expect(WS.last.sent[0]).not.toHaveProperty('token')
  })

  it('сохраняет токен из welcome и состояние из state, считает сдвиг часов', () => {
    const s = store()
    s.getState().connect('ws://h:1/ws')
    WS.last.open()
    WS.last.say({ type: 'welcome', protocol: 1, memberId: 'm1', token: 'NEW', isHost: false, serverNow: now + 500 })
    expect(data['kb.token.h:1']).toBe('NEW')
    WS.last.say({ type: 'state', lobby, you: { memberId: 'm1', role: 'player', isHost: false }, serverNow: now - 200 })
    expect(s.getState()).toMatchObject({ status: 'open', lobby: { name: 'L' }, you: { memberId: 'm1' }, serverOffset: -200 })
    expect(s.getState().game).toBeUndefined()
  })

  it('ошибка сервера сохраняется; clearError сбрасывает', () => {
    const s = store()
    s.getState().connect('ws://h:1/ws')
    WS.last.open()
    WS.last.say({ type: 'error', code: 'nickTaken', params: { suggestion: 'A 2' }, request: 'join' })
    expect(s.getState().lastError).toEqual({ code: 'nickTaken', params: { suggestion: 'A 2' }, request: 'join', at: now })
    s.getState().clearError()
    expect(s.getState().lastError).toBeUndefined()
  })

  it('кик удаляет токен и закрывает сессию без переподключения', () => {
    data['kb.token.h:1'] = 'T'
    const s = store()
    s.getState().connect('ws://h:1/ws')
    WS.last.open()
    WS.last.say({ type: 'kicked' })
    WS.last.close(4001)
    expect(data['kb.token.h:1']).toBeUndefined()
    expect(s.getState()).toMatchObject({ status: 'closed', closeReason: 'kicked' })
  })

  it('send работает только при открытом соединении', () => {
    const s = store()
    s.getState().connect('ws://h:1/ws')
    expect(s.getState().send({ type: 'ping' })).toBe(false)
    WS.last.open()
    expect(s.getState().send({ type: 'start' })).toBe(true)
    expect(WS.last.sent.at(-1)).toEqual({ type: 'start' })
  })

  it('disconnect закрывает и очищает лобби', () => {
    const s = store()
    s.getState().connect('ws://h:1/ws')
    WS.last.open()
    WS.last.say({ type: 'state', lobby, serverNow: now })
    s.getState().disconnect()
    expect(s.getState().lobby).toBeUndefined()
    expect(s.getState().status).toBe('closed')
  })

  it('повторный connect закрывает прежнее подключение', () => {
    const s = store()
    s.getState().connect('ws://a:1/ws')
    const first = WS.last
    first.open()
    s.getState().connect('ws://b:2/ws')
    expect(first.readyState).toBe(3)
    expect(s.getState().url).toBe('ws://b:2/ws')
  })
})
