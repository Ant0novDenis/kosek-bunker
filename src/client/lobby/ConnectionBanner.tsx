import { useTranslation } from 'react-i18next'
import { useSession } from '../net/sessionStore'

/** Состояние соединения с хостом и что можно сделать. */
export function ConnectionBanner({ onOtherAddress, onLeave }: { onOtherAddress?: () => void; onLeave?: () => void }) {
  const { t } = useTranslation()
  const status = useSession((s) => s.status)
  const reason = useSession((s) => s.closeReason)
  const retryInMs = useSession((s) => s.retryInMs)
  if (status === 'open' || status === 'idle') return null
  let text: string
  if (status === 'connecting') text = t('conn.connecting')
  else if (status === 'reconnecting') text = t('conn.reconnecting')
  else if (status === 'failed') text = t('conn.failed')
  else if (reason === 'kicked') text = t('conn.kicked')
  else if (reason === 'protocol') text = t('conn.protocol')
  else if (reason === 'replaced') text = t('conn.replaced')
  else return null
  return (
    <section className={`panel notice ${status === 'reconnecting' || status === 'connecting' ? 'warning' : 'error'}`} role="status">
      <p>{text}</p>
      {status === 'reconnecting' && retryInMs !== undefined && (
        <p className="muted small">{t('conn.retryIn', { seconds: Math.round(retryInMs / 1000) })}</p>
      )}
      <div className="row">
        {onOtherAddress && <button onClick={onOtherAddress}>{t('conn.otherAddress')}</button>}
        {onLeave && <button onClick={onLeave}>{t('conn.toMenu')}</button>}
      </div>
    </section>
  )
}
