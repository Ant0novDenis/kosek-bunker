import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LANGUAGES, isLanguage } from '@shared/i18n/language'
import type { AppInfo } from '@shared/ipc'
import { getBridge } from '../bridge'
import { setLanguage } from '../i18n'
import { BackButton } from './BackButton'

export function SettingsScreen() {
  const { t, i18n } = useTranslation()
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

      <section className="panel">
        <label className="field">
          <span>{t('settings.language')}</span>
          <select
            value={i18n.language}
            onChange={(e) => {
              if (isLanguage(e.target.value)) void setLanguage(e.target.value)
            }}
          >
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {t(`settings.languages.${l}`)}
              </option>
            ))}
          </select>
        </label>
      </section>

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
