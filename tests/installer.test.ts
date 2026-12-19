import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { FIREWALL_RULES, netshAddArgs, netshDeleteArgs } from '../src/main/firewall'

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

describe('установщик', () => {
  const yml = read('electron-builder.yml')
  it('Windows: установщик NSIS и портативный exe', () => {
    expect(yml).toMatch(/target:\s*\n\s+- nsis\s*\n\s+- portable/)
  })
  it('мастер на русском: выбор папки, для всех пользователей, ярлыки', () => {
    for (const line of ['oneClick: false', 'perMachine: true', 'allowToChangeInstallationDirectory: true', 'createDesktopShortcut: always', 'createStartMenuShortcut: true', 'include: build/installer.nsh', 'artifactName: KosekBunker-${version}-setup.exe']) {
      expect(yml).toContain(line)
    }
    expect(yml).toMatch(/installerLanguages:\s*\n\s+- ru_RU/)
  })
  it('правила брандмауэра ставятся при установке и снимаются при удалении — те же, что у кнопки', () => {
    const nsh = read('build/installer.nsh')
    const [install, uninstall] = nsh.split('!macro customUnInstall')
    for (const r of FIREWALL_RULES) {
      expect(install).toContain(`netsh ${netshAddArgs(r).join(' ')}`)
      expect(uninstall).toContain(`netsh ${netshDeleteArgs(r).join(' ')}`)
    }
  })
  it('релиз на GitHub публикуется сразу (черновик не видно приложению)', () => {
    expect(yml).toMatch(/publish:[\s\S]*releaseType: release/)
  })

  it('сборка локально не публикует релиз', () => {
    const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> }
    expect(pkg.scripts['dist']).toContain('--publish never')
    expect(pkg.scripts['dist:portable']).toContain('--publish never')
  })
})
