import { useTranslation } from 'react-i18next'
import type { GameView } from '@core/game/view'
import type { LobbyView } from '@shared/protocol'
import { getSession } from '../net/sessionStore'
import { Avatar } from '../profile/Avatar'
import { loc } from './gameText'

/** Все игроки и их открытые карты; ведущему — открыть/скрыть и заменить карту. */
export function TablePanel({ view, lobby, myId }: { view: GameView; lobby: LobbyView; myId?: string }) {
  const { t, i18n } = useTranslation()
  const leader = view.viewer.kind === 'leader'
  const send = getSession().getState().send
  const online = (id: string) => lobby.members.find((m) => m.id === id)?.connected ?? false
  const catName = (id: string) => loc(view.categories.find((c) => c.id === id)?.name, i18n.language)
  return (
    <section className="panel table">
      <h3>{t('game.table')}</h3>
      <div className="players-grid">
        {view.players.map((p) => (
          <article key={p.id} className={`player-card ${p.status} ${view.turn?.speaker === p.id ? 'speaking' : ''} ${p.id === myId ? 'me' : ''}`}>
            <header>
              <span className={`dot ${online(p.id) ? 'on' : 'off'}`} aria-hidden="true" />
              <Avatar name={p.name} src={lobby.members.find((m) => m.id === p.id)?.avatar} size={30} />
              <strong>{p.name}</strong>
              {view.turn?.speaker === p.id && <span className="badge accent">{t('game.speaking')}</span>}
              {p.status === 'exiled' && <span className="badge">{t('game.exiled')}</span>}
              {p.status === 'kicked' && <span className="badge">{t('game.kicked')}</span>}
              {p.hasVoted && <span className="badge">{t('game.voted')}</span>}
              {p.actionsLeft !== undefined && p.actionsLeft > 0 && <span className="badge" title={t('actions.left')}>🂠 {p.actionsLeft}</span>}
            </header>
            <ul className="card-list compact">
              {p.cards.map((c) => (
                <li key={c.slot} className={`card-row ${c.revealed ? 'revealed' : 'hidden'}`}>
                  <span className="card-cat">{catName(c.category)}</span>
                  <span className="card-text">
                    {c.card && (c.revealed || leader || p.id === myId) ? loc(c.card.text, i18n.language) : t('game.hidden')}
                  </span>
                  {leader && p.status !== 'kicked' && (
                    <span className="leader-tools">
                      <button onClick={() => send({ type: 'action', action: { type: 'setRevealed', player: p.id, slot: c.slot, revealed: !c.revealed } })}>
                        {c.revealed ? t('game.hide') : t('game.show')}
                      </button>
                      <select
                        aria-label={t('game.replace')}
                        value=""
                        onChange={(e) => e.target.value && send({ type: 'action', action: { type: 'editCard', player: p.id, slot: c.slot, card: e.target.value } })}
                      >
                        <option value="">{t('game.replace')}</option>
                        {(view.leaderOptions?.[c.category] ?? []).map((o) => (
                          <option key={o.id} value={o.id}>
                            {loc(o.text, i18n.language)}
                          </option>
                        ))}
                      </select>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  )
}
