import { useTranslation } from 'react-i18next'
import { FinalPanel } from '../game/FinalPanel'
import { loc, nameOf } from '../game/gameText'
import { TablePanel } from '../game/TablePanel'
import { Timer } from '../game/Timer'
import { WorldPanel } from '../game/WorldPanel'
import { useSession } from '../net/sessionStore'
import { useGameSounds } from '../sound/soundStore'

/** Общий экран для ТВ: крупно, только открытая информация, сам переключается по фазам. */
export function ScreenMode() {
  const { t, i18n } = useTranslation()
  const lobby = useSession((s) => s.lobby)
  const view = useSession((s) => s.game)
  const status = useSession((s) => s.status)
  useGameSounds(view, undefined)

  if (!lobby) return <main className="screen tv"><h1 className="tv-title">{status === 'open' ? '…' : t('conn.connecting')}</h1></main>
  if (!view) {
    const players = lobby.members.filter((m) => m.role === 'player')
    return (
      <main className="screen tv">
        <h1 className="tv-title">{lobby.name}</h1>
        <p className="tv-sub">{t('screen.join', { url: location.origin })}</p>
        <ul className="tv-names">
          {players.map((m) => (
            <li key={m.id}>{m.name}</li>
          ))}
        </ul>
      </main>
    )
  }

  const name = (id: string) => nameOf(view, id)
  let headline: string
  switch (view.phase) {
    case 'turns':
      headline = t('game.speakerIs', { name: name(view.turn!.speaker) })
      break
    case 'justification':
      headline = t('game.justifyIs', { name: name(view.turn!.speaker) })
      break
    case 'voting':
    case 'revote':
      headline = t('screen.voting', { voted: view.vote!.votedCount, total: view.vote!.eligibleCount })
      break
    case 'roundResult':
      headline = view.lastResult?.exiled.length ? t('game.resultExiled', { names: view.lastResult.exiled.map(name).join(', ') }) : t('game.resultNobody')
      break
    case 'final':
      headline = t('final.headline')
      break
    case 'ended':
      headline = t('game.survivors', { names: (view.survivors ?? []).map(name).join(', ') })
      break
    default:
      headline = t(`game.phase.${view.phase}`)
  }

  return (
    <main className="screen tv wide">
      <header className="tv-header">
        <div>
          <div className="tv-phase">{t(`game.phase.${view.phase}`)}</div>
          {view.round > 0 && <div className="tv-round">{t('game.round', { round: view.round, total: view.totalRounds })} · {t('game.seats', { seats: view.seats })}</div>}
        </div>
        <Timer {...(view.deadline !== undefined ? { deadline: view.deadline } : {})} />
      </header>
      <h1 className="tv-headline">{headline}</h1>
      <FinalPanel view={view} />
      <div className="tv-grid">
        {view.phase === 'intro' && view.catastrophe?.intro && (
          <section className="panel intro-text tv-intro">
            <p>{loc(view.catastrophe.intro, i18n.language)}</p>
          </section>
        )}
        <WorldPanel view={view} />
        <TablePanel view={view} lobby={lobby} />
      </div>
    </main>
  )
}
