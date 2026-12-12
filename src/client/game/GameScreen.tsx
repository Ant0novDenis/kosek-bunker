import { useTranslation } from 'react-i18next'
import { getSession, useSession } from '../net/sessionStore'

/** Экран партии. Полный интерфейс — этап 4. */
export function GameScreen() {
  const { t } = useTranslation()
  const game = useSession((s) => s.game)
  const you = useSession((s) => s.you)
  return (
    <section className="panel">
      <h2>{t('lobby.gameRunning')}</h2>
      <p className="muted">{game ? `${game.phase} · ${game.round}` : ''}</p>
      {you?.isHost && <button onClick={() => getSession().getState().send({ type: 'backToLobby' })}>{t('lobby.backToLobby')}</button>}
    </section>
  )
}
