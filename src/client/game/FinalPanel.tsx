import { useTranslation } from 'react-i18next'
import type { GameView } from '@core/game/view'
import { loc, nameOf } from './gameText'

/** Финал: угрозы и справилась ли каждая группа; истории выживания. */
export function FinalPanel({ view }: { view: GameView }) {
  const { t, i18n } = useTranslation()
  const f = view.final
  if (!f) return null
  const mark = (ok: boolean) => <span className={ok ? 'ok' : 'error'}>{ok ? t('final.ok') : t('final.fail')}</span>
  return (
    <section className="panel final">
      <h3>{t('final.title')}</h3>
      <ul className="threat-list">
        {f.threats.map((th) => (
          <li key={th.id}>
            <strong>{loc(th.title, i18n.language)}</strong>
            <p className="small">{loc(th.text, i18n.language)}</p>
            <p className="small">
              {t('final.inside')}: {mark(th.bunker)} · {t('final.outside')}: {mark(th.outside)}
            </p>
            <p className="small muted">
              {th.copers.length > 0 ? t('final.copers', { names: th.copers.map((id) => nameOf(view, id)).join(', ') }) : t('final.nobodyCopes')}
            </p>
          </li>
        ))}
      </ul>
      <div className="stories">
        <p>
          <strong>{t(f.bunkerSurvived ? 'final.bunkerSurvived' : 'final.bunkerDied')}</strong> {loc(f.story.bunker, i18n.language)}
        </p>
        <p>
          <strong>{t(f.outsideSurvived ? 'final.outsideSurvived' : 'final.outsideDied')}</strong> {loc(f.story.outside, i18n.language)}
        </p>
      </div>
    </section>
  )
}
