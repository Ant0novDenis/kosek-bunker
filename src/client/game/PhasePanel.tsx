import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { GameAction } from '@core/game/types'
import type { GameView } from '@core/game/view'
import { getSession } from '../net/sessionStore'
import { isController, loc, nameOf } from './gameText'

type You = { memberId: string; role: string; isHost: boolean } | undefined

/** Что происходит сейчас и что я могу сделать. */
export function PhasePanel({ view, you }: { view: GameView; you: You }) {
  const { t, i18n } = useTranslation()
  const send = getSession().getState().send
  const act = (action: GameAction) => send({ type: 'action', action })
  const ctl = isController(view, you)
  /** Раунд без голосования: только открываем черты и обсуждаем. */
  const quiet = view.round > 0 && view.exilesThisRound === 0
  const myId = you?.memberId
  const me = view.players.find((p) => p.id === myId)
  const alive = me?.status === 'alive'
  const name = (id: string) => nameOf(view, id)
  const catNames = (ids: string[]) => ids.map((id) => loc(view.categories.find((c) => c.id === id)?.name, i18n.language)).join(', ')
  const [picked, setPicked] = useState<string[]>([])

  let body: React.ReactNode = null
  switch (view.phase) {
    case 'intro':
      body = <p>{t('game.introText')}</p>
      break
    case 'event': {
      const ev = view.event!
      const decided = ev.participant !== undefined
      body = (
        <>
          <p className="strong">{loc(ev.title, i18n.language)}</p>
          <p>{loc(ev.text, i18n.language)}</p>
          {decided ? (
            <p className={ev.success ? 'ok strong' : 'error strong'}>
              {t(ev.success ? 'event.success' : 'event.fail', { name: name(ev.participant!) })} {loc(ev.resultText, i18n.language)}
            </p>
          ) : ev.mode === 'vote' ? (
            <>
              <p className="muted small">{t('event.voteHint', { voted: ev.votedCount })}</p>
              {alive && (
                <div className="vote-grid">
                  {view.players.filter((p) => p.status === 'alive' && p.id !== myId).map((p) => (
                    <button key={p.id} className={`vote-btn ${ev.myVote === p.id ? 'on' : ''}`} onClick={() => act({ type: 'eventVote', target: p.id })}>
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </>
          ) : ev.mode === 'volunteer' ? (
            <>
              <p className="muted small">{t('event.volunteerHint')}</p>
              {alive && <button className="primary big" onClick={() => act({ type: 'volunteer' })}>{t('event.volunteer')}</button>}
            </>
          ) : view.viewer.kind === 'leader' ? (
            <div className="vote-grid">
              {view.players.filter((p) => p.status === 'alive').map((p) => (
                <button key={p.id} className="vote-btn" onClick={() => act({ type: 'eventPick', player: p.id })}>{p.name}</button>
              ))}
            </div>
          ) : (
            <p>{t('game.waitLeader')}</p>
          )}
        </>
      )
      break
    }
    case 'turns': {
      const speaker = view.turn!.speaker
      if (speaker === myId) {
        const done = view.turn!.must.length === 0 && view.turn!.free === 0
        body = (
          <>
            <p className="strong">{t('game.yourTurn')}</p>
            {view.turn!.must.length > 0 && <p className="accent-text">{t('game.mustReveal', { categories: catNames(view.turn!.must) })}</p>}
            {view.turn!.must.length === 0 && view.turn!.free > 0 && <p>{t('game.freeReveal')}</p>}
            {done && <p className="muted">{t('game.allDone')}</p>}
            <button className="primary big" disabled={!done} onClick={() => act({ type: 'endTurn' })}>
              {t('game.endTurn')}
            </button>
          </>
        )
      } else body = <p className="strong">{t('game.speakerIs', { name: name(speaker) })}</p>
      break
    }
    case 'justification': {
      const speaker = view.turn!.speaker
      body =
        speaker === myId ? (
          <>
            <p className="strong">{t('game.yourJustify')}</p>
            <button className="primary big" onClick={() => act({ type: 'endTurn' })}>
              {t('game.endSpeech')}
            </button>
          </>
        ) : (
          <p className="strong">{t('game.justifyIs', { name: name(speaker) })}</p>
        )
      break
    }
    case 'discussion':
      body = <p>{t(quiet ? 'game.discussionQuiet' : 'game.discussionText')}</p>
      break
    case 'voting':
    case 'revote': {
      const v = view.vote!
      body = (
        <>
          <p className="strong">
            {view.phase === 'revote' ? t('game.revoteText', { names: v.candidates.map(name).join(', ') }) : t('game.votingText', { slots: v.slots })}
          </p>
          <p className="muted small">{t('game.votes', { voted: v.votedCount, total: v.eligibleCount })}</p>
          {alive ? (
            <div className="vote-grid">
              {v.candidates
                .filter((id) => id !== myId)
                .map((id) => (
                  <button key={id} className={`vote-btn ${v.myVote === id ? 'on' : ''}`} onClick={() => act({ type: 'vote', target: id })}>
                    {name(id)}
                    {v.myVote === id && <span className="small"> · {t('game.yourVote')}</span>}
                  </button>
                ))}
              {v.myVote && <button onClick={() => act({ type: 'vote', target: null })}>{t('game.withdraw')}</button>}
            </div>
          ) : (
            <p className="muted">{t('game.cantVote')}</p>
          )}
        </>
      )
      break
    }
    case 'leaderDecision': {
      const v = view.vote!
      const decider = view.leaderMode ? view.viewer.kind === 'leader' : !!you?.isHost
      body =
        decider ? (
          <>
            <p className="strong">{t('game.leaderPickText', { slots: v.slots })}</p>
            <div className="vote-grid">
              {v.candidates.map((id) => (
                <label key={id} className={`chip ${picked.includes(id) ? 'on' : ''}`}>
                  <input type="checkbox" checked={picked.includes(id)} onChange={() => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))} />
                  {name(id)}
                </label>
              ))}
            </div>
            <button
              className="primary"
              disabled={picked.length !== v.slots}
              onClick={() => {
                act({ type: 'leaderPick', players: picked })
                setPicked([])
              }}
            >
              {t('game.leaderPick')}
            </button>
          </>
        ) : (
          <p>{t(view.leaderMode ? 'game.waitLeader' : 'game.waitHost')}</p>
        )
      break
    }
    case 'roundResult': {
      const r = view.lastResult
      body = (
        <>
          <p className="strong">{r && r.exiled.length ? t('game.resultExiled', { names: r.exiled.map(name).join(', ') }) : t('game.resultNobody')}</p>
          {r && Object.keys(r.counts).length > 0 && (
            <ul className="result-counts small">
              {Object.entries(r.counts)
                .sort((a, b) => b[1] - a[1])
                .map(([id, n]) => (
                  <li key={id}>
                    {name(id)} — {n}
                    {r.votes && (
                      <span className="muted">
                        {' '}
                        ({Object.entries(r.votes).filter(([, target]) => target === id).map(([voter]) => name(voter)).join(', ')})
                      </span>
                    )}
                  </li>
                ))}
            </ul>
          )}
        </>
      )
      break
    }
    case 'final':
      body = <p className="strong">{t('final.headline')}</p>
      break
    case 'ended':
      body = <p className="strong">{t('game.survivors', { names: (view.survivors ?? []).map(name).join(', ') })}</p>
      break
  }

  const controlKey = view.phase as keyof typeof CONTROL_PHASES
  const controlLabel = view.phase === 'discussion' && quiet ? t('game.control.discussionQuiet') : t(`game.control.${view.phase}`)
  return (
    <section className={`panel phase phase-${view.phase}`}>
      {body}
      {ctl && CONTROL_PHASES[controlKey] && (
        <div className="row control">
          <button onClick={() => act({ type: 'next' })}>{controlLabel}</button>
        </div>
      )}
    </section>
  )
}

const CONTROL_PHASES = {
  intro: true,
  event: true,
  turns: true,
  justification: true,
  discussion: true,
  voting: true,
  revote: true,
  roundResult: true,
  final: true,
} as const
