import { describe, expect, it, vi } from 'vitest'
import { createFirewall, FIREWALL_RULES, netshAddArgs, netshDeleteArgs } from './firewall'

describe('правила брандмауэра', () => {
  it('два правила по портам: TCP 47800 (сайт и игра), UDP 47801 (поиск хоста)', () => {
    expect(FIREWALL_RULES).toEqual([
      { name: 'KosekBunker-TCP-47800', protocol: 'TCP', port: 47800 },
      { name: 'KosekBunker-UDP-47801', protocol: 'UDP', port: 47801 },
    ])
    expect(netshAddArgs(FIREWALL_RULES[0]!)).toEqual([
      'advfirewall', 'firewall', 'add', 'rule', 'name=KosekBunker-TCP-47800', 'dir=in', 'action=allow',
      'protocol=TCP', 'localport=47800', 'profile=any', 'enable=yes',
    ])
    expect(netshDeleteArgs(FIREWALL_RULES[1]!)).toEqual(['advfirewall', 'firewall', 'delete', 'rule', 'name=KosekBunker-UDP-47801'])
  })

  it('статус: правило есть, если netsh находит оба', async () => {
    const run = vi.fn(async (_cmd: string, args: string[]) => ({ code: args.some((a) => a.includes('UDP')) ? 1 : 0 }))
    const fw = createFirewall({ platform: 'win32', run })
    expect(await fw.status()).toEqual({ supported: true, allowed: false })
    expect(run).toHaveBeenCalledWith('netsh', ['advfirewall', 'firewall', 'show', 'rule', 'name=KosekBunker-TCP-47800'])
    run.mockImplementation(async () => ({ code: 0 }))
    expect(await fw.status()).toEqual({ supported: true, allowed: true })
  })

  it('разрешить: одна команда с правами администратора, сначала удаляет старые правила', async () => {
    const calls: [string, string[]][] = []
    const run = vi.fn(async (cmd: string, args: string[]) => {
      calls.push([cmd, args])
      return { code: 0 }
    })
    const fw = createFirewall({ platform: 'win32', run })
    expect(await fw.allow()).toEqual({ ok: true, allowed: true })
    const [cmd, args] = calls[0]!
    expect(cmd).toBe('powershell')
    const script = args.at(-1)!
    expect(script).toContain('-Verb RunAs')
    expect(script).toContain('delete rule name=KosekBunker-TCP-47800')
    expect(script).toContain('add rule name=KosekBunker-UDP-47801 dir=in action=allow protocol=UDP localport=47801')
  })

  it('отказ в правах — понятный результат, не исключение; не Windows — не поддерживается', async () => {
    const fw = createFirewall({ platform: 'win32', run: async (cmd) => ({ code: cmd === 'powershell' ? 1 : 1 }) })
    expect(await fw.allow()).toEqual({ ok: false, reason: 'denied' })
    const linux = createFirewall({ platform: 'linux', run: vi.fn() })
    expect(await linux.status()).toEqual({ supported: false, allowed: false })
    expect(await linux.allow()).toEqual({ ok: false, reason: 'unsupported' })
  })
})
