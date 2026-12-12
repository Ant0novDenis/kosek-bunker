import { networkInterfaces, type NetworkInterfaceInfo } from 'node:os'

export interface NetAddress {
  name: string
  address: string
  netmask: string
  private: boolean
  /** Похоже на виртуальный адаптер (VPN, Hyper-V, VirtualBox, Docker, WSL). */
  virtual: boolean
}

const VIRTUAL = /vEthernet|VirtualBox|VMware|Hyper-V|WSL|Docker|vpn|Amnezia|TAP|TUN|Tailscale|ZeroTier|Hamachi|Radmin|Bluetooth/i

const octets = (ip: string) => ip.split('.').map(Number)

function isPrivate(ip: string) {
  const [a, b] = octets(ip)
  return a === 10 || (a === 172 && b! >= 16 && b! <= 31) || (a === 192 && b === 168)
}

/** IPv4-адреса компьютера без loopback и link-local. */
export function listIPv4(ifaces: NodeJS.Dict<NetworkInterfaceInfo[]> = networkInterfaces()): NetAddress[] {
  const out: NetAddress[] = []
  for (const [name, list] of Object.entries(ifaces)) {
    for (const i of list ?? []) {
      if (i.family !== 'IPv4' || i.internal || i.address.startsWith('169.254.')) continue
      out.push({ name, address: i.address, netmask: i.netmask, private: isPrivate(i.address), virtual: VIRTUAL.test(name) })
    }
  }
  return out
}

function rank(a: NetAddress) {
  const [x] = octets(a.address)
  const priv = a.private ? (x === 192 ? 0 : x === 10 ? 1 : 2) : 50
  return priv + (a.virtual ? 100 : 0)
}

/** Основной адрес для ссылки и QR: частный, не виртуальный; 192.168 → 10 → 172.16–31. */
export function pickPrimary(list: readonly NetAddress[]): NetAddress | undefined {
  return [...list].sort((a, b) => rank(a) - rank(b))[0]
}

/** Широковещательный адрес подсети. */
export function broadcastFor(address: string, netmask: string): string {
  const a = octets(address)
  const m = octets(netmask)
  return a.map((v, i) => (v | (~m[i]! & 255)) & 255).join('.')
}
