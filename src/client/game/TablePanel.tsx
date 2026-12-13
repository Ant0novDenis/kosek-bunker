import { useTranslation } from 'react-i18next'
import type { GameView } from '@core/game/view'
import type { LobbyView } from '@shared/protocol'
import { getSession } from '../net/sessionStore'
import { Avatar } from '../profile/Avatar'
import { useLook } from '../theme/lookStore'
import { loc } from './gameText'

type ViewPlayer = GameView['players'][number]
type ViewCard = ViewPlayer['cards'][number]

/** Все игроки и их открытые карты; ведущему — открыть/скрыть и заменить карту. Вид «Классика» — таблица. */
export function TablePanel({ view, lobby, myId }: { view: GameView; lobby: LobbyView; myId?: string }) {
  const { t, i18n } = useTranslation()
  const look = useLook((s) => s.look)
  const leader = view.viewer.kind === 'leader'
  const send = getSession().getState().send
  const member = (id: string) => lobby.members.find((m) => m.id === id)
  const catName = (id: string) => loc(view.categories.find((c) => c.id === id)?.name, i18n.language)

  const cardText = (p: ViewPlayer, c: ViewCard) =>
    c.card && (c.revealed || leader || p.id === myId) ? loc(c.card.text, i18n.language) : t('game.hidden')

  const leaderTools = (p: ViewPlayer, c: ViewCard) =>
    leader && p.status !== 'kicked' ? (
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
    ) : null

  const who = (p: ViewPlayer) => (
    <>
      <span className={`dot ${member(p.id)?.connected ? 'on' : 'off'}`} aria-hidden="true" />
      <Avatar name={p.name} src={member(p.id)?.avatar} size={30} />
      <strong>{p.name}</strong>
      {view.turn?.speaker === p.id && <span className="badge accent">{t('game.speaking')}</span>}
      {p.status === 'exiled' && <span className="badge">{t('game.exiled')}</span>}
      {p.status === 'kicked' && <span className="badge">{t('game.kicked')}</span>}
      {p.hasVoted && <span className="badge">{t('game.voted')}</span>}
      {p.actionsLeft !== undefined && p.actionsLeft > 0 && (
        <span className="badge" title={t('actions.left')}>
          🂠 {p.actionsLeft}
        </span>
      )}
    </>
  )

  const rowClass = (p: ViewPlayer) => `${p.status} ${view.turn?.speaker === p.id ? 'speaking' : ''} ${p.id === myId ? 'me' : ''}`

  if (look === 'classic') {
    return (
      <section className="panel table classic-table">
        <h3>{t('game.table')}</h3>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th scope="col">{t('game.playerCol')}</th>
                {view.categories.map((c) => (
                  <th key={c.id} scope="col">
                    {loc(c.name, i18n.language)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {view.players.map((p) => (
                <tr key={p.id} className={rowClass(p)}>
                  <td className="who">
                    <div className="who-inner">{who(p)}</div>
                  </td>
                  {view.categories.map((cat) => (
                    <td key={cat.id}>
                      {p.cards
                        .filter((c) => c.category === cat.id)
                        .map((c) => (
                          <div key={c.slot} className={`cell-card ${c.revealed ? 'revealed' : 'hidden'}`}>
                            <span>{cardText(p, c)}</span>
                            {leaderTools(p, c)}
                          </div>
                        ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    )
  }

  return (
    <section className="panel table">
      <h3>{t('game.table')}</h3>
      <div className="players-grid">
        {view.players.map((p) => (
          <article key={p.id} className={`player-card ${rowClass(p)}`}>
            <header>{who(p)}</header>
            <ul className="card-list compact">
              {p.cards.map((c) => (
                <li key={c.slot} className={`card-row ${c.revealed ? 'revealed' : 'hidden'}`}>
                  <span className="card-cat">{catName(c.category)}</span>
                  <span className="card-text">{cardText(p, c)}</span>
                  {leaderTools(p, c)}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  )
}
