import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { HostStartResult, SaveInfo } from '@shared/host'
import { getBridge } from '../bridge'

/** Незавершённая партия: продолжить, удалить; загрузить сохранение из файла. */
export function SavedGamePanel({ port, onStarted }: { port: number; onStarted: (r: Extract<HostStartResult, { ok: true }>) => void }) {
  const { t, i18n } = useTranslation()
  const bridge = getBridge()
  const [info, setInfo] = useState<SaveInfo | undefined>()
  const [confirm, setConfirm] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    void bridge?.saves?.info().then(setInfo)
  }, [bridge])
  if (!bridge?.saves) return null

  const handle = (r: HostStartResult | { ok: false; code: 'cancelled' }) => {
    if (r.ok) onStarted(r)
    else if (r.code !== 'cancelled') setError(t('saves.importFailed', { message: 'message' in r && r.message ? r.message : r.code }))
  }
  const time = info ? new Date(info.savedAt).toLocaleString(i18n.language) : ''

  return (
    <section className="panel saved-game">
      {info && (
        <div className="notice warning">
          <p>
            <strong>{t('saves.pending', { name: info.name })}</strong>
            <br />
            <span className="small">{t('saves.details', { round: info.round, players: info.players, time })}</span>
          </p>
          {confirm ? (
            <div className="row">
              <span>{t('saves.confirmDiscard')}</span>
              <button
                className="danger"
                onClick={() => {
                  void bridge.saves.discard().then(() => setInfo(undefined))
                  setConfirm(false)
                }}
              >
                {t('saves.yes')}
              </button>
              <button onClick={() => setConfirm(false)}>{t('saves.no')}</button>
            </div>
          ) : (
            <div className="row">
              <button className="primary" onClick={() => void bridge.saves.resume(port).then(handle)}>
                {t('saves.resume')}
              </button>
              <button className="danger" onClick={() => setConfirm(true)}>
                {t('saves.discard')}
              </button>
            </div>
          )}
        </div>
      )}
      <div className="row">
        <button onClick={() => void bridge.saves.importFile(port).then(handle)}>{t('saves.importFile')}</button>
      </div>
      <p className="muted small">{t('saves.importHint')}</p>
      {error && <p className="error">{error}</p>}
    </section>
  )
}
