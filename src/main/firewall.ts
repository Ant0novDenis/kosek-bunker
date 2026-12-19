import { spawn } from 'node:child_process'
import type { FirewallAllowResult, FirewallStatus } from '@shared/ipc'

/**
 * Правила брандмауэра Windows для игры по сети: входящие TCP 47800 (страница и игра) и
 * UDP 47801 (поиск хоста). Правила по портам, а не по программе: портативная версия при
 * каждом запуске распаковывается в новую временную папку. profile=any — домашний Wi-Fi
 * в Windows часто отмечен как «общественная сеть».
 */
export const FIREWALL_RULES = [
  { name: 'KosekBunker-TCP-47800', protocol: 'TCP', port: 47800 },
  { name: 'KosekBunker-UDP-47801', protocol: 'UDP', port: 47801 },
] as const

type Rule = (typeof FIREWALL_RULES)[number]

export const netshAddArgs = (r: Rule) => [
  'advfirewall', 'firewall', 'add', 'rule', `name=${r.name}`, 'dir=in', 'action=allow',
  `protocol=${r.protocol}`, `localport=${r.port}`, 'profile=any', 'enable=yes',
]
export const netshDeleteArgs = (r: Rule) => ['advfirewall', 'firewall', 'delete', 'rule', `name=${r.name}`]

export type Runner = (cmd: string, args: string[]) => Promise<{ code: number }>

export interface Firewall {
  status(): Promise<FirewallStatus>
  /** Добавить правила; Windows один раз спрашивает права администратора. */
  allow(): Promise<FirewallAllowResult>
}

export function createFirewall(deps: { platform: string; run?: Runner }): Firewall {
  const run = deps.run ?? runProcess
  const supported = deps.platform === 'win32'
  const status = async (): Promise<FirewallStatus> => {
    if (!supported) return { supported: false, allowed: false }
    for (const r of FIREWALL_RULES) {
      const { code } = await run('netsh', ['advfirewall', 'firewall', 'show', 'rule', `name=${r.name}`])
      if (code !== 0) return { supported: true, allowed: false }
    }
    return { supported: true, allowed: true }
  }
  return {
    status,
    async allow() {
      if (!supported) return { ok: false, reason: 'unsupported' }
      // Одна команда с повышением прав: старые правила убираем (без ошибки, если их нет), новые добавляем.
      const cmds = FIREWALL_RULES.flatMap((r) => [`netsh ${netshDeleteArgs(r).join(' ')} >nul 2>&1`, `netsh ${netshAddArgs(r).join(' ')}`])
      const script = `$p = Start-Process -FilePath cmd.exe -ArgumentList '/c ${cmds.join(' & ')}' -Verb RunAs -WindowStyle Hidden -Wait -PassThru; exit $p.ExitCode`
      const { code } = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', script])
      if (code !== 0) return { ok: false, reason: 'denied' }
      const s = await status()
      return s.allowed ? { ok: true, allowed: true } : { ok: false, reason: 'notApplied' }
    },
  }
}

function runProcess(cmd: string, args: string[]): Promise<{ code: number }> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { windowsHide: true, stdio: 'ignore' })
    p.on('error', () => resolve({ code: -1 }))
    p.on('exit', (code) => resolve({ code: code ?? -1 }))
  })
}
