import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { getBridge } from '../bridge'
import { getSession } from '../net/sessionStore'
import { useNav } from '../state/nav'
import { lastLobbyName } from '../storage/prefs'
import { SavedGamePanel } from '../lobby/SavedGamePanel'
import { BackButton } from './BackButton'

export const DEFAULT_PORT = 47800

export function CreateLobbyScreen() {
  const { t } = useTranslation()
  const bridge = getBridge()
  const go = useNav((s) => s.go)
  const [name, setName] = useState(() => lastLobbyName.get() || t('create.defaultName'))
  const [port, setPort] = useState(String(DEFAULT_PORT))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<{ text: string; running?: boolean } | null>(null)

  const enter = (p: number, hostKey: string) => {
    getSession().getState().connect(`ws://127.0.0.1:${p}/ws`, { hostKey })
    go({ name: 'lobby' })
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!bridge) return
    setBusy(true)
    setError(null)
    try {
      const r = await bridge.host.start({ name: name.trim(), port: Number(port) })
      if (r.ok) {
        lastLobbyName.set(name.trim())
        enter(r.info.port, r.info.hostKey)
      } else if (r.code === 'portBusy') setError({ text: t('create.portBusy', { port: r.port ?? port }) })
      else if (r.code === 'alreadyRunning') setError({ text: t('create.alreadyRunning'), running: true })
      else setError({ text: t('create.failed', { message: r.message ?? '' }) })
    } finally {
      setBusy(false)
    }
  }

  const openRunning = async () => {
    const info = await bridge?.host.info()
    if (info) enter(info.port, info.hostKey)
  }

  return (
    <main className="screen">
      <BackButton />
      <h2>{t('create.title')}</h2>
      {!bridge ? (
        <p className="muted">{t('create.desktopOnly')}</p>
      ) : (
        <form className="panel" onSubmit={(e) => void submit(e)}>
          <label className="field">
            <span>{t('create.name')}</span>
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="field">
            <span>{t('create.port')}</span>
            <input type="number" min={1024} max={65535} value={port} onChange={(e) => setPort(e.target.value)} />
          </label>
          <p className="muted small">{t('create.portHint')}</p>
          {error && (
            <div className="notice error">
              <p>{error.text}</p>
              {error.running && (
                <button type="button" onClick={() => void openRunning()}>
                  {t('create.openRunning')}
                </button>
              )}
            </div>
          )}
          <button className="primary" type="submit" disabled={busy || !name.trim()}>
            {busy ? t('create.starting') : t('create.start')}
          </button>
        </form>
      )}
      {bridge && <SavedGamePanel port={Number(port) || DEFAULT_PORT} onStarted={(r) => enter(r.info.port, r.info.hostKey)} />}
    </main>
  )
}
