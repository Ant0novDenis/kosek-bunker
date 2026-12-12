import { useTranslation } from 'react-i18next'
import { play, useSound } from './soundStore'

export function SoundSection() {
  const { t } = useTranslation()
  const s = useSound()
  return (
    <section className="panel">
      <h3>{t('sound.title')}</h3>
      <div className="row">
        <label className="chip">
          <input type="checkbox" checked={s.enabled} onChange={(e) => s.set({ enabled: e.target.checked })} />
          {t('sound.enabled')}
        </label>
        <label className="field inline">
          <span>{t('sound.volume')}</span>
          <input type="range" min={0} max={1} step={0.05} value={s.volume} disabled={!s.enabled} onChange={(e) => s.set({ volume: Number(e.target.value) })} />
        </label>
        <button disabled={!s.enabled} onClick={() => play('yourTurn')}>
          {t('sound.test')}
        </button>
      </div>
    </section>
  )
}
