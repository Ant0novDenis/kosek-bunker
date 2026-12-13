import { useTranslation } from 'react-i18next'
import { EFFECT_TYPES, type Effect, type EffectType, type Pack } from '@core/pack/types'

export function defaultEffect(type: EffectType, pack: Pack): Effect {
  const category = pack.categories[0]?.id ?? ''
  switch (type) {
    case 'swapCategory':
    case 'revealCategory':
    case 'rerollCategory':
    case 'stealCard':
    case 'shuffleCategory':
      return { type, category }
    case 'changeSeats':
      return { type, delta: 1 }
    default:
      return { type } as Effect
  }
}

/** Список эффектов карты действия: тип и его параметры. */
export function EffectsEditor({ pack, value, onChange }: { pack: Pack; value: Effect[]; onChange: (v: Effect[]) => void }) {
  const { t } = useTranslation()
  const lang = pack.languages[0] ?? 'ru'
  const set = (i: number, e: Effect) => onChange(value.map((x, k) => (k === i ? e : x)))
  return (
    <div className="effects">
      {value.map((e, i) => (
        <div key={i} className="effect-row row">
          <label className="field inline">
            <span>{t('eff.effect')}</span>
            <select value={e.type} onChange={(ev) => set(i, defaultEffect(ev.target.value as EffectType, pack))}>
              {EFFECT_TYPES.map((x) => (
                <option key={x} value={x}>
                  {t(`eff.types.${x}`)}
                </option>
              ))}
            </select>
          </label>
          {'category' in e && (
            <label className="field inline">
              <span>{t('cond.category')}</span>
              <select value={e.category} onChange={(ev) => set(i, { ...e, category: ev.target.value })}>
                {pack.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name[lang] || c.id}
                  </option>
                ))}
              </select>
            </label>
          )}
          {e.type === 'rerollCategory' && (
            <label className="field inline">
              <span>{t('eff.tag')}</span>
              <input
                value={e.tag ?? ''}
                onChange={(ev) => {
                  const { tag: _t, ...rest } = e
                  set(i, ev.target.value.trim() ? { ...rest, tag: ev.target.value.trim() } : rest)
                }}
              />
            </label>
          )}
          {e.type === 'changeSeats' && (
            <label className="field inline">
              <span>{t('eff.delta')}</span>
              <input type="number" min={-5} max={5} value={e.delta} onChange={(ev) => set(i, { type: 'changeSeats', delta: Number(ev.target.value) })} />
            </label>
          )}
          <button type="button" className="danger" onClick={() => onChange(value.filter((_, k) => k !== i))}>
            {t('eff.remove')}
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...value, { type: 'immunity' }])}>
        {t('eff.add')}
      </button>
    </div>
  )
}
