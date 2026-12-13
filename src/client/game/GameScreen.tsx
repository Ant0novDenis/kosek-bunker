import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getBridge } from '../bridge'
import { MembersPanel } from '../lobby/MembersPanel'
import { getSession, useSession } from '../net/sessionStore'
import { ActionsPanel } from './ActionsPanel'
import { FinalPanel } from './FinalPanel'
import { IntroWindow } from './IntroWindow'
import { LogPanel } from './LogPanel'
import { MyCards } from './MyCards'
import { PhasePanel } from './PhasePanel'
import { TablePanel } from './TablePanel'
import { Timer } from './Timer'
import { WorldPanel } from './WorldPanel'
import { useGameSounds } from '../sound/soundStore'
import { useLook } from '../theme/lookStore'

/** Экран партии: шапка, что сейчас происходит, мои карты, стол, мир, журнал. */
export function GameScreen() {
  const { t } = useTranslation()
  const view = useSession((s) => s.game)
  const lobby = useSession((s) => s.lobby)
  const you = useSession((s) => s.you)
  useGameSounds(view, view?.viewer.kind === 'player' ? view.viewer.id : undefined)
  const [confirmLobby, setConfirmLobby] = useState(false)
  const [exported, setExported] = useState('')
  const isHostWindow = useSession((s) => s.isHostWindow)
  const classic = useLook((s) => s.look === 'classic')
  const bridge = getBridge()
  if (!view || !lobby) return null
  const myId = view.viewer.kind === 'player' ? view.viewer.id : undefined
  const alive = view.players.filter((p) => p.status === 'alive').length

  const service = (
    <>
      {(you?.isHost || you?.role === 'leader') && (
        <details className="panel">
          <summary>{t('game.participants')}</summary>
          <MembersPanel />
        </details>
      )}
      {isHostWindow && bridge?.saves && view.phase !== 'ended' && (
        <div className="row">
          <button
            onClick={() =>
              void bridge.saves.exportFile().then((r) => {
                if (r.ok) setExported(t('saves.exported', { path: r.path }))
              })
            }
          >
            {t('saves.export')}
          </button>
          {exported && <span className="muted small">{exported}</span>}
        </div>
      )}
      {you?.isHost && (
        <div className="row">
          {confirmLobby ? (
            <>
              <span>{t('game.confirmToLobby')}</span>
              <button className="danger" onClick={() => getSession().getState().send({ type: 'backToLobby' })}>
                {t('lobby.yes')}
              </button>
              <button onClick={() => setConfirmLobby(false)}>{t('lobby.no')}</button>
            </>
          ) : (
            <button onClick={() => (view.phase === 'ended' ? getSession().getState().send({ type: 'backToLobby' }) : setConfirmLobby(true))}>
              {view.phase === 'ended' ? t('game.toLobby') : t('game.endGame')}
            </button>
          )}
        </div>
      )}
    </>
  )

  return (
    <div className="game">
      <IntroWindow key={view.phase === 'intro' ? 'intro' : 'off'} view={view} you={you} />
      <header className="game-header panel">
        <div>
          <strong>{t(`game.phase.${view.phase}`)}</strong>
          {view.round > 0 && <span className="muted"> · {t('game.round', { round: view.round, total: view.totalRounds })}</span>}
        </div>
        <div className="muted small">
          {t('game.seats', { seats: view.seats })} · {t('game.alive', { count: alive })}
          {view.round > 0 && view.phase !== 'ended' && <> · {t('game.exilesNow', { count: view.exilesThisRound })}</>}
        </div>
        <Timer {...(view.deadline !== undefined ? { deadline: view.deadline } : {})} />
      </header>

      {classic ? (
        <>
          <PhasePanel view={view} you={you} />
          <FinalPanel view={view} />
          <TablePanel view={view} lobby={lobby} {...(myId ? { myId } : {})} />
          <div className="game-grid">
            <div className="game-main">
              {myId ? <MyCards view={view} myId={myId} /> : <p className="muted small">{t('game.spectating')}</p>}
            </div>
            <div className="game-side">
              {myId && <ActionsPanel view={view} myId={myId} />}
              <WorldPanel view={view} />
            </div>
          </div>
          <div className="game-service">
            <LogPanel view={view} />
            {service}
          </div>
        </>
      ) : (
        <div className="game-grid">
          <div className="game-main">
            <PhasePanel view={view} you={you} />
            <FinalPanel view={view} />
            {myId ? <MyCards view={view} myId={myId} /> : <p className="muted small">{t('game.spectating')}</p>}
            {myId && <ActionsPanel view={view} myId={myId} />}
            <WorldPanel view={view} />
          </div>
          <div className="game-side">
            <TablePanel view={view} lobby={lobby} {...(myId ? { myId } : {})} />
            <LogPanel view={view} />
            {service}
          </div>
        </div>
      )}
    </div>
  )
}
