import { useTranslation } from 'react-i18next'
import type { GameView } from '@core/game/view'
import { describeEvent } from './gameText'

export function LogPanel({ view }: { view: GameView }) {
  const { t, i18n } = useTranslation()
  const recent = [...view.log].reverse().slice(0, 60)
  return (
    <details className="panel log">
      <summary>{t('game.log')}</summary>
      <ol className="log-list">
        {recent.map((ev) => (
          <li key={ev.seq}>{describeEvent(ev, view, t, i18n.language)}</li>
        ))}
      </ol>
    </details>
  )
}
