import { useTranslation } from 'react-i18next'
import type { GameView } from '@core/game/view'
import { loc } from './gameText'

export function WorldPanel({ view }: { view: GameView }) {
  const { t, i18n } = useTranslation()
  if (!view.catastrophe && !view.bunker) return null
  return (
    <section className="panel world">
      {view.catastrophe && (
        <details open={view.phase === 'intro'}>
          <summary>
            <strong>{t('game.catastrophe')}:</strong> {loc(view.catastrophe.title, i18n.language)}
          </summary>
          <p>{loc(view.catastrophe.text, i18n.language)}</p>
        </details>
      )}
      {view.bunker && (
        <div className="bunker">
          <h4>{t('game.bunker')}</h4>
          <p className="small">{t('game.bunkerParams', view.bunker)}</p>
          <ul className="bunker-cards">
            {view.bunker.cards.map((c) => (
              <li key={c.id} className="card-chip">
                {loc(c.text, i18n.language)}
              </li>
            ))}
          </ul>
          {view.bunker.total > view.bunker.cards.length && (
            <p className="muted small">{t('game.bunkerHidden', { count: view.bunker.total - view.bunker.cards.length })}</p>
          )}
        </div>
      )}
    </section>
  )
}
