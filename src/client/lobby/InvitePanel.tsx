import { FirewallPanel } from '../system/FirewallPanel'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Diagnostics, HostInfo } from '@shared/host'
import { getBridge } from '../bridge'

/** Для окна хоста: ссылка и QR для телефонов, другие адреса, проверка доступности. */
export function InvitePanel() {
  const { t } = useTranslation()
  const bridge = getBridge()
  const [info, setInfo] = useState<HostInfo | undefined>()
  const [diag, setDiag] = useState<Diagnostics | undefined>()
  const [checking, setChecking] = useState(false)
  useEffect(() => {
    void bridge?.host.info().then(setInfo)
  }, [bridge])
  if (!bridge || !info) return null

  const check = async () => {
    setChecking(true)
    try {
      setDiag(await bridge.host.diagnostics())
    } finally {
      setChecking(false)
    }
  }
  const reach = (address: string) => diag?.addresses.find((a) => a.address === address)?.reachable

  return (
    <section className="panel invite">
      <h3>{t('lobby.invite')}</h3>
      <div className="invite-body">
        <img className="qr" src={info.qr} alt={info.primaryUrl} width={180} height={180} />
        <div>
          <p className="invite-url mono">{info.primaryUrl}</p>
          <p className="muted small">{t('lobby.inviteHint')}</p>
        </div>
      </div>
      {info.addresses.length > 1 && (
        <details>
          <summary>{t('lobby.otherAddresses')}</summary>
          <ul className="addr-list">
            {info.addresses.slice(1).map((a) => (
              <li key={a.address} className="mono small">
                {a.url} <span className="muted">({a.name}{a.virtual ? `, ${t('lobby.virtual')}` : ''})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <FirewallPanel />
      <div className="row">
        <button disabled={checking} onClick={() => void check()}>
          {checking ? t('lobby.diagRunning') : t('lobby.diagnostics')}
        </button>
      </div>
      {diag && (
        <>
          <ul className="addr-list">
            {info.addresses.map((a) => (
              <li key={a.address} className="small">
                <span className="mono">{a.url}</span> —{' '}
                <span className={reach(a.address) ? 'ok' : 'error'}>{reach(a.address) ? t('lobby.diagOk') : t('lobby.diagFail')}</span>
              </li>
            ))}
          </ul>
          <p className="muted small">{t('lobby.diagHelp')}</p>
        </>
      )}
    </section>
  )
}
