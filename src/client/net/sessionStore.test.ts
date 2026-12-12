import { describe, expect, it } from 'vitest'
import { sameOriginWsUrl, wsUrlFromAddress } from './sessionStore'

describe('адреса', () => {
  it('wsUrlFromAddress понимает IP, IP:порт, ссылку', () => {
    expect(wsUrlFromAddress('192.168.1.5')).toBe('ws://192.168.1.5:47800/ws')
    expect(wsUrlFromAddress(' 192.168.1.5:47900 ')).toBe('ws://192.168.1.5:47900/ws')
    expect(wsUrlFromAddress('http://10.0.0.2:47800/')).toBe('ws://10.0.0.2:47800/ws')
    expect(wsUrlFromAddress('my-pc.local')).toBe('ws://my-pc.local:47800/ws')
    expect(wsUrlFromAddress('')).toBeUndefined()
    expect(wsUrlFromAddress('1.2.3.4:99999')).toBeUndefined()
    expect(wsUrlFromAddress('a b')).toBeUndefined()
  })
  it('sameOriginWsUrl', () => {
    expect(sameOriginWsUrl({ protocol: 'http:', host: '192.168.1.5:47800' })).toBe('ws://192.168.1.5:47800/ws')
    expect(sameOriginWsUrl({ protocol: 'https:', host: 'x' })).toBe('wss://x/ws')
  })
})
