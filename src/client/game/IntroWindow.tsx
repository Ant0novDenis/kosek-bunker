import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { GameView } from '@core/game/view'
import { getSession } from '../net/sessionStore'
import { isController, loc } from './gameText'

type You = { memberId: string; role: string; isHost: boolean } | undefined

/**
 * Окно вступления: что случилось (катастрофа и подводка из пака), каков бункер.
 * Ведущий (без ведущего — хост) начинает игру; игрок может свернуть окно.
 */
export function IntroWindow({ view, you }: { view: GameView; you: You }) {
  const { t, i18n } = useTranslation()
  const ctl = isController(view, you)
  const [open, setOpen] = useState(true)
  if (view.phase !== 'intro') return null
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
        {view.catastrophe?.intro && (
          <section className="intro-block intro-text">
            <p>{loc(view.catastrophe.intro, lang)}</p>
          </section>
        )}
        {view.bunker && (
          <section className="intro-block">
            <h4>{t('game.bunker')}</h4>
            <p>{t('game.bunkerParams', view.bunker)}</p>
            <p className="muted small">{t('intro.bunkerHint')}</p>
          </section>
        )}
        <div className="row intro-actions">
          {ctl ? (
            <button className="primary big" onClick={() => getSession().getState().send({ type: 'action', action: { type: 'next' } })}>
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
