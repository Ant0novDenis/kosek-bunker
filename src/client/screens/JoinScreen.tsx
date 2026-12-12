import { useEffect, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { DiscoveredLobbyInfo } from '@shared/host'
import { PROTOCOL_VERSION } from '@shared/protocol'
import { getBridge } from '../bridge'
import { getSession, wsUrlFromAddress } from '../net/sessionStore'
import { useNav } from '../state/nav'
import { lastAddress } from '../storage/prefs'
import { BackButton } from './BackButton'

export function JoinScreen() {
  const { t } = useTranslation()
  const bridge = getBridge()
  const go = useNav((s) => s.go)
  const [found, setFound] = useState<DiscoveredLobbyInfo[]>([])
  const [address, setAddress] = useState(() => lastAddress.get())
  const [bad, setBad] = useState(false)

  useEffect(() => {
    if (!bridge) return
    let alive = true
    const poll = () => void bridge.discovery.list().then((l) => alive && setFound(l))
    poll()
    const h = setInterval(poll, 1000)
    return () => {
      alive = false
      clearInterval(h)
    }
  }, [bridge])

  const connect = (url: string) => {
    getSession().getState().connect(url)
    go({ name: 'lobby' })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const url = wsUrlFromAddress(address)
    setBad(!url)
    if (url) {
      lastAddress.set(address.trim())
      connect(url)
    }
  }

  return (
    <main className="screen">
      <BackButton />
      <h2>{t('join.title')}</h2>
      {bridge && (
        <section className="panel">
          <h3>{t('join.found')}</h3>
          {found.length === 0 ? (
            <p className="muted small">{t('join.searching')} {t('join.noneFound')}</p>
          ) : (
            <ul className="found-list">
              {found.map((l) => (
                <li key={`${l.address}:${l.port}`} className="row">
                  <strong>{l.name}</strong>
                  <span className="muted small mono">{l.address}:{l.port}</span>
                  <span className="muted small">{t('join.players', { count: l.players })}</span>
                  {l.phase === 'game' && <span className="badge">{t('join.inGame')}</span>}
                  {l.protocol !== PROTOCOL_VERSION && <span className="badge warning">{t('join.otherVersion')}</span>}
                  <button className="primary" onClick={() => connect(`ws://${l.address}:${l.port}/ws`)}>
                    {t('join.connect')}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <form className="panel" onSubmit={submit}>
        <label className="field">
          <span>{t('join.manual')}</span>
          <input value={address} placeholder="192.168.1.5:47800" onChange={(e) => setAddress(e.target.value)} />
          <span className="muted small">{t('join.manualHint')}</span>
        </label>
        {bad && <p className="error">{t('join.badAddress')}</p>}
        <button className="primary" type="submit" disabled={!address.trim()}>
          {t('join.connect')}
        </button>
      </form>
    </main>
  )
}
