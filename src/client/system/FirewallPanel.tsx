import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FirewallStatus } from '@shared/ipc'
import { getBridge } from '../bridge'

/** Разрешение входящих подключений в брандмауэре Windows (нужно портативной версии). */
export function FirewallPanel() {
  const { t } = useTranslation()
  const fw = getBridge()?.firewall
  const [status, setStatus] = useState<FirewallStatus | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let alive = true
    void fw?.status().then((s) => alive && setStatus(s))
    return () => {
      alive = false
    }
  }, [fw])
  if (!fw || !status?.supported) return null

  const allow = async () => {
    setBusy(true)
    setError('')
    const r = await fw.allow()
    setBusy(false)
    if (r.ok) setStatus({ supported: true, allowed: true })
    else setError(t(`firewall.${r.reason}`))
  }

  return (
    <div className="firewall">
      {status.allowed ? (
        <p className="ok small">✓ {t('firewall.allowed')}</p>
      ) : (
        <>
          <p className="small">{t('firewall.notAllowed')}</p>
          <button disabled={busy} onClick={() => void allow()}>
            {t('firewall.allow')}
          </button>
        </>
      )}
      {error && <p className="error small">{error}</p>}
    </div>
  )
}
