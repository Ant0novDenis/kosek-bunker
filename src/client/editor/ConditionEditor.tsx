import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { CONDITION_TYPES, type Condition, type ConditionType, type Pack } from '@core/pack/types'

/** Условие по умолчанию для типа. */
export function defaultCondition(type: ConditionType, pack: Pack): Condition {
  const cat = pack.categories[0]
  switch (type) {
    case 'all':
    case 'any':
      return { type, of: [] }
    case 'not':
      return { type, of: { type: 'hasTag', tag: '' } }
    case 'hasTag':
      return { type, tag: '' }
    case 'hasCard':
      return { type, category: cat?.id ?? '', card: cat?.cards[0]?.id ?? '' }
    case 'bunkerHasTag':
      return { type, tag: '' }
    case 'playerCount':
    case 'aliveCount':
      return { type, min: 1 }
    case 'chance':
      return { type, p: 0.5 }
  }
}

const num = (v: string): number | undefined => (v.trim() === '' ? undefined : Number(v))

/** Конструктор условия (рекурсивный): выбор типа и его полей. */
export function ConditionEditor({
  pack,
  value,
  onChange,
  removable,
}: {
  pack: Pack
  value: Condition | undefined
  onChange: (v: Condition | undefined) => void
  removable?: boolean
}) {
  const { t } = useTranslation()
  const lang = pack.languages[0] ?? 'ru'
  const catName = (id: string) => pack.categories.find((c) => c.id === id)?.name[lang] || id

  const typeSelect = (
    <label className="field inline">
      <span>{t('cond.type')}</span>
      <select value={value?.type ?? ''} onChange={(e) => onChange(e.target.value ? defaultCondition(e.target.value as ConditionType, pack) : undefined)}>
        <option value="">{t('cond.none')}</option>
        {CONDITION_TYPES.map((c) => (
          <option key={c} value={c}>
            {t(`cond.types.${c}`)}
          </option>
        ))}
      </select>
    </label>
  )

  let body: React.ReactNode = null
  if (value) {
    switch (value.type) {
      case 'all':
      case 'any':
        body = (
          <div className="cond-children">
            {value.of.map((child, i) => (
              <ConditionEditor
                key={i}
                pack={pack}
                value={child}
                removable
                onChange={(c) => onChange({ ...value, of: c ? value.of.map((x, k) => (k === i ? c : x)) : value.of.filter((_, k) => k !== i) })}
              />
            ))}
            <button type="button" onClick={() => onChange({ ...value, of: [...value.of, { type: 'hasTag', tag: '' }] })}>
              {t('cond.add')}
            </button>
          </div>
        )
        break
      case 'not':
        body = (
          <div className="cond-children">
            <ConditionEditor pack={pack} value={value.of} onChange={(c) => onChange(c ? { type: 'not', of: c } : undefined)} />
          </div>
        )
        break
      case 'hasTag':
        body = (
          <div className="row">
            <label className="field inline">
              <span>{t('cond.tag')}</span>
              <TagInput value={value.tag} tags={cardTags(pack, value.category)} onChange={(tag) => onChange({ ...value, tag })} />
            </label>
            <label className="field inline">
              <span>{t('cond.category')}</span>
              <select
                value={value.category ?? ''}
                onChange={(e) => {
                  const { category: _c, ...rest } = value
                  onChange(e.target.value ? { ...rest, category: e.target.value } : rest)
                }}
              >
                <option value="">{t('cond.anyCategory')}</option>
                {pack.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {catName(c.id)}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )
        break
      case 'hasCard': {
        const cat = pack.categories.find((c) => c.id === value.category)
        body = (
          <div className="row">
            <label className="field inline">
              <span>{t('cond.category')}</span>
              <select value={value.category} onChange={(e) => onChange({ type: 'hasCard', category: e.target.value, card: pack.categories.find((c) => c.id === e.target.value)?.cards[0]?.id ?? '' })}>
                {pack.categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {catName(c.id)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field inline">
              <span>{t('cond.card')}</span>
              <select value={value.card} onChange={(e) => onChange({ ...value, card: e.target.value })}>
                {(cat?.cards ?? []).map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.text[lang] || k.id}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )
        break
      }
      case 'bunkerHasTag':
        body = (
          <label className="field inline">
            <span>{t('cond.tag')}</span>
            <TagInput value={value.tag} tags={bunkerTags(pack)} onChange={(tag) => onChange({ ...value, tag })} />
          </label>
        )
        break
      case 'playerCount':
      case 'aliveCount':
        body = (
          <div className="row">
            {(['min', 'max'] as const).map((k) => (
              <label key={k} className="field inline">
                <span>{t(`cond.${k}`)}</span>
                <input
                  type="number"
                  min={0}
                  value={value[k] ?? ''}
                  onChange={(e) => {
                    const v = num(e.target.value)
                    const next = { ...value }
                    if (v === undefined) delete next[k]
                    else next[k] = v
                    onChange(next)
                  }}
                />
              </label>
            ))}
          </div>
        )
        break
      case 'chance':
        body = (
          <label className="field inline">
            <span>{t('cond.p')}</span>
            <input type="number" min={0} max={1} step={0.05} value={value.p} onChange={(e) => onChange({ type: 'chance', p: Number(e.target.value) })} />
          </label>
        )
        break
    }
  }

  return (
    <div className={`cond ${value ? `cond-${value.type}` : 'cond-empty'}`}>
      <div className="row">
        {typeSelect}
        {removable && (
          <button type="button" className="danger" onClick={() => onChange(undefined)}>
            {t('cond.remove')}
          </button>
        )}
      </div>
      {body}
    </div>
  )
}

/** Теги карт пака (или одной категории) — для подсказки в поле «Тег». */
function cardTags(pack: Pack, category?: string): string[] {
  const cats = category ? pack.categories.filter((c) => c.id === category) : pack.categories
  return [...new Set(cats.flatMap((c) => c.cards.flatMap((k) => k.tags)))].sort((a, b) => a.localeCompare(b))
}

function bunkerTags(pack: Pack): string[] {
  return [...new Set((pack.bunker?.cards ?? []).flatMap((k) => k.tags))].sort((a, b) => a.localeCompare(b))
}

/** Поле тега с выпадающей подсказкой уже существующих тегов. */
function TagInput({ value, tags, onChange }: { value: string; tags: string[]; onChange: (tag: string) => void }) {
  const id = useId()
  return (
    <>
      <input value={value} list={id} onChange={(e) => onChange(e.target.value.trim())} />
      <datalist id={id}>
        {tags.map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
    </>
  )
}
