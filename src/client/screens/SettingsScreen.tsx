import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AppInfo } from '@shared/ipc'
import { getBridge } from '../bridge'
import { DeviceSettings } from '../ui/DeviceSettings'
import { FirewallPanel } from '../system/FirewallPanel'
import { UpdatePanel } from '../system/UpdatePanel'
import { BackButton } from './BackButton'

export function SettingsScreen() {
  const { t } = useTranslation()
  const bridge = getBridge()
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [logsError, setLogsError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    bridge
      ?.getAppInfo()
      .then((i) => alive && setInfo(i))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [bridge])

  const openLogs = async () => {
    setLogsError(null)
    const res = await bridge?.openLogsFolder()
    if (res && !res.ok) setLogsError(res.reason)
  }

  return (
    <main className="screen">
      <BackButton />
      <h2>{t('settings.title')}</h2>

      <DeviceSettings />

      {bridge?.firewall && (
        <section className="panel">
          <h3>{t('settings.network')}</h3>
          <FirewallPanel />
        </section>
      )}
      <UpdatePanel />

      <section className="panel">
        <h3>{t('settings.logs')}</h3>
        {bridge ? (
          <>
            <p className="muted">{t('settings.logsHint')}</p>
            {info && <p className="muted mono">{info.logsDir}</p>}
            <button onClick={() => void openLogs()}>{t('settings.openLogs')}</button>
            {logsError && <p className="error">{t('errors.openLogsFailed', { reason: logsError })}</p>}
          </>
        ) : (
          <p className="muted">{t('settings.logsDesktopOnly')}</p>
        )}
      </section>

      {info && <p className="muted small">{t('app.version', { version: info.version })}</p>}
    </main>
  )
}
