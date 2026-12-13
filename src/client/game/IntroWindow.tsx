import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { GameView } from '@core/game/view'
import { getSession } from '../net/sessionStore'
import { isController, loc } from './gameText'

type You = { memberId: string; role: string; isHost: boolean } | undefined

const MAX = 2000

/**
 * Окно вступления: что случилось (катастрофа), каков бункер и подводка ведущего.
 * Ведущий (без ведущего — хост) пишет подводку, показывает её всем и начинает игру.
 */
export function IntroWindow({ view, you }: { view: GameView; you: You }) {
  const { t, i18n } = useTranslation()
  const ctl = isController(view, you)
  const [open, setOpen] = useState(true)
  const [draft, setDraft] = useState(view.introText ?? '')
  useEffect(() => setDraft((d) => (d === '' ? (view.introText ?? '') : d)), [view.introText])
  if (view.phase !== 'intro') return null
  const send = (action: Parameters<typeof act>[0]) => act(action)
  const lang = i18n.language

  if (!open) {
    return (
      <button className="intro-reopen" onClick={() => setOpen(true)}>
        {t('intro.title')}
      </button>
    )
  }

  return (
    <div className="intro-backdrop">
      <div className="intro-window panel" role="dialog" aria-modal="true" aria-labelledby="intro-title">
        <h2 id="intro-title">{t('intro.title')}</h2>
        {view.catastrophe && (
          <section className="intro-block">
            <h3 className="intro-catastrophe">{loc(view.catastrophe.title, lang)}</h3>
            <p>{loc(view.catastrophe.text, lang)}</p>
          </section>
        )}
        {view.bunker && (
          <section className="intro-block">
            <h4>{t('game.bunker')}</h4>
            <p>{t('game.bunkerParams', view.bunker)}</p>
            <p className="muted small">{t('intro.bunkerHint')}</p>
          </section>
        )}

        {ctl ? (
          <section className="intro-block">
            <label className="field">
              <span>{t('intro.leaderText')}</span>
              <textarea rows={5} maxLength={MAX} value={draft} placeholder={t('intro.placeholder')} onChange={(e) => setDraft(e.target.value)} />
            </label>
            <div className="row">
              <button onClick={() => send({ type: 'setIntro', text: draft })} disabled={draft.trim() === (view.introText ?? '')}>
                {t('intro.publish')}
              </button>
              <span className="muted small">{view.introText ? t('intro.published') : t('intro.notPublished')}</span>
            </div>
          </section>
        ) : (
          view.introText && (
            <section className="intro-block intro-text">
              <p>{view.introText}</p>
            </section>
          )
        )}

        <div className="row intro-actions">
          {ctl ? (
            <button className="primary big" onClick={() => send({ type: 'next' })}>
              {t('intro.start')}
            </button>
          ) : (
            <p className="muted">{t('intro.waiting')}</p>
          )}
          <button onClick={() => setOpen(false)}>{t('intro.collapse')}</button>
        </div>
      </div>
    </div>
  )
}

function act(action: { type: 'setIntro'; text: string } | { type: 'next' }) {
  getSession().getState().send({ type: 'action', action })
}
