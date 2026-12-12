import { useTranslation } from 'react-i18next'
import type { GameView } from '@core/game/view'
import { getSession } from '../net/sessionStore'
import { loc } from './gameText'

/** Свои карты; в свой ход — кнопки «Открыть». */
export function MyCards({ view, myId }: { view: GameView; myId: string }) {
  const { t, i18n } = useTranslation()
  const me = view.players.find((p) => p.id === myId)
  if (!me) return null
  const myTurn = view.phase === 'turns' && view.turn?.speaker === myId
  const must = view.turn?.must ?? []
  const canReveal = (category: string) => myTurn && (must.includes(category) || (view.turn?.free ?? 0) > 0)
  const catName = (id: string) => loc(view.categories.find((c) => c.id === id)?.name, i18n.language)
  return (
    <section className="panel my-cards">
      <h3>{t('game.myCards')}</h3>
      {me.status !== 'alive' && <p className="muted small">{t('game.exiledYou')}</p>}
      <ul className="card-list">
        {me.cards.map((c) => (
          <li key={c.slot} className={`card-row ${c.revealed ? 'revealed' : 'hidden'} ${myTurn && must.includes(c.category) && !c.revealed ? 'must' : ''}`}>
            <span className="card-cat">{catName(c.category)}</span>
            <span className="card-text">{c.card ? loc(c.card.text, i18n.language) : '—'}</span>
            {!c.revealed && canReveal(c.category) ? (
              <button className="primary" onClick={() => getSession().getState().send({ type: 'action', action: { type: 'reveal', slot: c.slot } })}>
                {t('game.reveal')}
              </button>
            ) : (
              <span className="muted small">{c.revealed ? '👁' : t('game.hidden')}</span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
