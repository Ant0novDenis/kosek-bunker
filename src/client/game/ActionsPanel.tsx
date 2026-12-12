import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { GameView, ViewAction } from '@core/game/view'
import { getSession } from '../net/sessionStore'
import { loc, nameOf } from './gameText'

const ANY_PHASES = new Set(['turns', 'discussion', 'voting', 'revote', 'justification'])
export const actionAllowedNow = (a: ViewAction, phase: string) => (a.phases.includes('any') ? ANY_PHASES.has(phase) : a.phases.includes(phase as never))

/** Мои карты действий: текст, когда можно, выбор цели, «Применить». */
export function ActionsPanel({ view, myId }: { view: GameView; myId: string }) {
  const { t, i18n } = useTranslation()
  const [targetFor, setTargetFor] = useState<Record<number, string>>({})
  const actions = view.myActions
  const me = view.players.find((p) => p.id === myId)
  if (!actions?.length) return null
  const others = view.players.filter((p) => p.status === 'alive' && p.id !== myId)
  const use = (a: ViewAction) =>
    getSession()
      .getState()
      .send({ type: 'action', action: { type: 'useAction', index: a.index, ...(a.target === 'chosen' ? { target: targetFor[a.index]! } : {}) } })

  return (
    <section className="panel actions">
      <h3>{t('actions.title')}</h3>
      <ul className="action-list">
        {actions.map((a) => {
          const allowed = me?.status === 'alive' && !a.used && actionAllowedNow(a, view.phase)
          const needsTarget = a.target === 'chosen'
          return (
            <li key={a.index} className={`action-card ${a.used ? 'used' : ''}`}>
              <div className="action-head">
                <strong>{loc(a.title, i18n.language)}</strong>
                {a.used && <span className="badge">{t('actions.used')}</span>}
              </div>
              <p className="small">{loc(a.text, i18n.language)}</p>
              <p className="muted small">
                {t('actions.when', { phases: a.phases.map((p) => t(p === 'any' ? 'actions.anyPhase' : `game.phase.${p}`)).join(', ') })}
              </p>
              {!a.used && (
                <div className="row">
                  {needsTarget && (
                    <label className="field inline">
                      <span>{t('actions.target')}</span>
                      <select value={targetFor[a.index] ?? ''} onChange={(e) => setTargetFor((m) => ({ ...m, [a.index]: e.target.value }))}>
                        <option value="">—</option>
                        {others.map((p) => (
                          <option key={p.id} value={p.id}>
                            {nameOf(view, p.id)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button className="primary" disabled={!allowed || (needsTarget && !targetFor[a.index])} onClick={() => use(a)}>
                    {t('actions.use')}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
