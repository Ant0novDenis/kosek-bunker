import { describe, expect, it } from 'vitest'
import { broadcastFor, listIPv4, pickPrimary, type NetAddress } from './netinfo'

const iface = (address: string, family: 'IPv4' | 'IPv6' = 'IPv4', internal = false, netmask = '255.255.255.0') =>
  ({ address, family, internal, netmask, mac: '00:00:00:00:00:00', cidr: null }) as never

describe('listIPv4', () => {
  it('берёт только внешние IPv4, помечает частные и виртуальные', () => {
    const list = listIPv4({
      'Ethernet': [iface('192.168.1.5'), iface('fe80::1', 'IPv6')],
      'Loopback Pseudo-Interface 1': [iface('127.0.0.1', 'IPv4', true, '255.0.0.0')],
      'vEthernet (WSL)': [iface('172.24.16.1', 'IPv4', false, '255.255.240.0')],
      'Wi-Fi': [iface('169.254.10.2'), iface('10.0.0.7')],
      'AmneziaVPN': [iface('100.64.0.2')],
    })
    expect(list).toEqual([
      { name: 'Ethernet', address: '192.168.1.5', netmask: '255.255.255.0', private: true, virtual: false },
      { name: 'vEthernet (WSL)', address: '172.24.16.1', netmask: '255.255.240.0', private: true, virtual: true },
      { name: 'Wi-Fi', address: '10.0.0.7', netmask: '255.255.255.0', private: true, virtual: false },
      { name: 'AmneziaVPN', address: '100.64.0.2', netmask: '255.255.255.0', private: false, virtual: true },
    ])
  })
})

describe('pickPrimary', () => {
  const a = (address: string, extra: Partial<NetAddress> = {}): NetAddress => ({
    name: 'x', address, netmask: '255.255.255.0', private: true, virtual: false, ...extra,
  })
  it('предпочитает 192.168, затем 10, затем 172.16–31; виртуальные — в последнюю очередь', () => {
    expect(pickPrimary([a('10.0.0.2'), a('192.168.0.3'), a('172.16.0.4')])!.address).toBe('192.168.0.3')
    expect(pickPrimary([a('172.16.0.4'), a('10.0.0.2')])!.address).toBe('10.0.0.2')
    expect(pickPrimary([a('192.168.56.1', { virtual: true }), a('10.1.1.1')])!.address).toBe('10.1.1.1')
    expect(pickPrimary([a('100.64.0.2', { private: false, virtual: true })])!.address).toBe('100.64.0.2')
    expect(pickPrimary([])).toBeUndefined()
  })
})

describe('broadcastFor', () => {
  it('вычисляет широковещательный адрес', () => {
    expect(broadcastFor('192.168.1.5', '255.255.255.0')).toBe('192.168.1.255')
    expect(broadcastFor('10.0.0.7', '255.0.0.0')).toBe('10.255.255.255')
    expect(broadcastFor('172.24.16.1', '255.255.240.0')).toBe('172.24.31.255')
  })
})
