import { useTranslation } from 'react-i18next'
import { uniqueId, type EditOp, type PathSeg } from '@core/editor/editor'
import type { ActionCard, ActionPhase, ActionTarget, Effect, LocalizedText, Pack } from '@core/pack/types'
import { ConditionEditor } from './ConditionEditor'
import { EffectsEditor } from './EffectsEditor'
import { useEditLang } from './editLang'

interface Props {
  pack: Pack
  apply: (op: EditOp) => void
  editable: boolean
}

const empty = (langs: string[]): LocalizedText => Object.fromEntries(langs.map((l) => [l, '']))

/** Поля текста на каждом языке пака по пути. */
export function LocalizedFields({ apply, path, value, label, multiline }: Props & { path: PathSeg[]; value: LocalizedText | undefined; label: string; multiline?: boolean }) {
  const lang = useEditLang()
  return (
    <div className="lang-inputs">
      {[lang].map((l) => (
        <label key={l} className="field">
          <span>{label}</span>
          {multiline ? (
            <textarea rows={3} value={value?.[l] ?? ''} onChange={(e) => apply({ type: 'setAt', path: [...path, l], value: e.target.value })} />
          ) : (
            <input value={value?.[l] ?? ''} onChange={(e) => apply({ type: 'setAt', path: [...path, l], value: e.target.value })} />
          )}
        </label>
      ))}
    </div>
  )
}

/** Строка управления элементом списка: выше/ниже/удалить. */
function ItemActions({ apply, path, index, length, editable, dropIfEmpty }: { apply: Props['apply']; path: PathSeg[]; index: number; length: number; editable: boolean; dropIfEmpty?: boolean }) {
  const { t } = useTranslation()
  if (!editable) return null
  return (
    <span className="row editor-card-actions">
      <button type="button" aria-label={t('editor.moveUp')} disabled={index === 0} onClick={() => apply({ type: 'moveAt', path, from: index, to: index - 1 })}>↑</button>
      <button type="button" aria-label={t('editor.moveDown')} disabled={index === length - 1} onClick={() => apply({ type: 'moveAt', path, from: index, to: index + 1 })}>↓</button>
      <button type="button" className="danger" aria-label={t('editor.remove')} onClick={() => apply({ type: 'removeAt', path, index, ...(dropIfEmpty ? { dropIfEmpty } : {}) })}>✕</button>
    </span>
  )
}

const IdTagsWeight = ({ apply, path, item, editable }: { apply: Props['apply']; path: PathSeg[]; item: { id: string; tags?: string[]; weight: number }; editable: boolean }) => {
  const { t } = useTranslation()
  return (
    <div className="row">
      <label className="field"><span>{t('editor.id')}</span><input value={item.id} disabled={!editable} onChange={(e) => apply({ type: 'setAt', path: [...path, 'id'], value: e.target.value })} /></label>
      {item.tags && (
        <label className="field"><span>{t('editor.tags')}</span><input value={item.tags.join(' ')} disabled={!editable} onChange={(e) => apply({ type: 'setAt', path: [...path, 'tags'], value: e.target.value.split(/\s+/).filter(Boolean) })} /></label>
      )}
      <label className="field"><span>{t('editor.weight')}</span><input type="number" min={0.1} max={100} step={0.1} value={item.weight} disabled={!editable} onChange={(e) => apply({ type: 'setAt', path: [...path, 'weight'], value: Number(e.target.value) })} /></label>
    </div>
  )
}

export function CatastrophesSection({ pack, apply, editable }: Props) {
  const { t } = useTranslation()
  const list = pack.catastrophes ?? []
  const add = () => {
    const item = { id: uniqueId('catastrophe', list.map((c) => c.id)), title: empty(pack.languages), text: empty(pack.languages), tags: [], weight: 1 }
    apply(list.length ? { type: 'insertAt', path: ['catastrophes'], value: item } : { type: 'setAt', path: ['catastrophes'], value: [item] })
  }
  return (
    <section className="panel">
      <h3>{t('mech.catastrophes')}</h3>
      <p className="muted small">{t('mech.catastrophesHint')}</p>
      <ol className="editor-cards">
        {list.map((c, i) => (
          <li key={`${c.id}-${i}`} className="editor-card">
            <div className="row">
              <IdTagsWeight apply={apply} path={['catastrophes', i]} item={c} editable={editable} />
              <ItemActions apply={apply} path={['catastrophes']} index={i} length={list.length} editable={editable} dropIfEmpty />
            </div>
            <LocalizedFields pack={pack} apply={apply} editable={editable} path={['catastrophes', i, 'title']} value={c.title} label={t('mech.title')} />
            <LocalizedFields pack={pack} apply={apply} editable={editable} path={['catastrophes', i, 'text']} value={c.text} label={t('mech.text')} multiline />
            <LocalizedFields pack={pack} apply={apply} editable={editable} path={['catastrophes', i, 'intro']} value={c.intro} label={t('mech.intro')} multiline />
          </li>
        ))}
      </ol>
      {editable && <button type="button" onClick={add}>{t('mech.addCatastrophe')}</button>}
    </section>
  )
}

export function BunkerSection({ pack, apply, editable }: Props) {
  const { t } = useTranslation()
  const b = pack.bunker
  if (!b) {
    return (
      <section className="panel">
        <h3>{t('mech.bunker')}</h3>
        <p className="muted small">{t('mech.bunkerNone')}</p>
        {editable && (
          <button type="button" onClick={() => apply({ type: 'setAt', path: ['bunker'], value: { area: { min: 40, max: 120 }, stay: { min: 6, max: 24 }, supplies: { min: 3, max: 12 }, cards: [] } })}>
            {t('mech.addBunker')}
          </button>
        )}
      </section>
    )
  }
  const range = (key: 'area' | 'stay' | 'supplies') => (
    <div className="row" key={key}>
      <span className="range-label">{t(`mech.${key}`)}</span>
      {(['min', 'max'] as const).map((k) => (
        <label key={k} className="field inline">
          <span>{t(`cond.${k}`)}</span>
          <input type="number" min={0} value={b[key][k]} onChange={(e) => apply({ type: 'setAt', path: ['bunker', key, k], value: Number(e.target.value) })} />
        </label>
      ))}
    </div>
  )
  return (
    <section className="panel">
      <div className="row editor-cat-head">
        <h3>{t('mech.bunker')}</h3>
        {editable && <button type="button" className="danger" onClick={() => apply({ type: 'setAt', path: ['bunker'], value: undefined })}>{t('mech.removeBunker')}</button>}
      </div>
      {range('area')}
      {range('stay')}
      {range('supplies')}
      <h4>{t('mech.bunkerCards', { count: b.cards.length })}</h4>
      <ol className="editor-cards">
        {b.cards.map((c, i) => (
          <li key={`${c.id}-${i}`} className="editor-card">
            <div className="row">
              <IdTagsWeight apply={apply} path={['bunker', 'cards', i]} item={c} editable={editable} />
              <ItemActions apply={apply} path={['bunker', 'cards']} index={i} length={b.cards.length} editable={editable} />
            </div>
            <LocalizedFields pack={pack} apply={apply} editable={editable} path={['bunker', 'cards', i, 'text']} value={c.text} label={t('editor.cardText')} />
          </li>
        ))}
      </ol>
      {editable && (
        <button type="button" onClick={() => apply({ type: 'insertAt', path: ['bunker', 'cards'], value: { id: uniqueId('room', b.cards.map((c) => c.id)), text: empty(pack.languages), tags: [], weight: 1 } })}>
          {t('mech.addBunkerCard')}
        </button>
      )}
    </section>
  )
}

const PHASES: ActionPhase[] = ['any', 'turns', 'discussion', 'voting', 'revote']
const TARGETS: ActionTarget[] = ['none', 'chosen', 'random', 'self', 'all']

export function ActionCardsSection({ pack, apply, editable }: Props) {
  const { t } = useTranslation()
  const list = pack.actionCards ?? []
  const add = () => {
    const item: ActionCard = { id: uniqueId('action', list.map((c) => c.id)), title: empty(pack.languages), text: empty(pack.languages), phases: ['any'], target: 'none', effects: [{ type: 'revealBunkerCard' }], weight: 1 }
    apply(list.length ? { type: 'insertAt', path: ['actionCards'], value: item } : { type: 'setAt', path: ['actionCards'], value: [item] })
  }
  return (
    <section className="panel">
      <h3>{t('mech.actionCards')}</h3>
      <p className="muted small">{t('mech.actionCardsHint')}</p>
      <ol className="editor-cards">
        {list.map((a, i) => {
          const togglePhase = (ph: ActionPhase) => {
            const has = a.phases.includes(ph)
            let next = has ? a.phases.filter((x) => x !== ph) : ph === 'any' ? ['any' as const] : [...a.phases.filter((x) => x !== 'any'), ph]
            if (next.length === 0) next = ['any']
            apply({ type: 'setAt', path: ['actionCards', i, 'phases'], value: next })
          }
          return (
            <li key={`${a.id}-${i}`} className="editor-card">
              <div className="row">
                <IdTagsWeight apply={apply} path={['actionCards', i]} item={a} editable={editable} />
                <ItemActions apply={apply} path={['actionCards']} index={i} length={list.length} editable={editable} dropIfEmpty />
              </div>
              <LocalizedFields pack={pack} apply={apply} editable={editable} path={['actionCards', i, 'title']} value={a.title} label={t('mech.title')} />
              <LocalizedFields pack={pack} apply={apply} editable={editable} path={['actionCards', i, 'text']} value={a.text} label={t('mech.text')} />
              <div className="row">
                <label className="field inline">
                  <span>{t('mech.target')}</span>
                  <select value={a.target} onChange={(e) => apply({ type: 'setAt', path: ['actionCards', i, 'target'], value: e.target.value })}>
                    {TARGETS.map((x) => <option key={x} value={x}>{t(`mech.targets.${x}`)}</option>)}
                  </select>
                </label>
                <span className="range-label">{t('mech.phases')}</span>
                {PHASES.map((ph) => (
                  <label key={ph} className={`chip ${a.phases.includes(ph) ? 'on' : ''}`}>
                    <input type="checkbox" checked={a.phases.includes(ph)} onChange={() => togglePhase(ph)} />
                    {ph === 'any' ? t('actions.anyPhase') : t(`game.phase.${ph}`)}
                  </label>
                ))}
              </div>
              <EffectsEditor pack={pack} value={a.effects} onChange={(v: Effect[]) => apply({ type: 'setAt', path: ['actionCards', i, 'effects'], value: v })} />
            </li>
          )
        })}
      </ol>
      {editable && <button type="button" onClick={add}>{t('mech.addActionCard')}</button>}
    </section>
  )
}

export function ThreatsSection({ pack, apply, editable }: Props) {
  const { t } = useTranslation()
  const list = pack.threats ?? []
  const add = () => {
    const item = { id: uniqueId('threat', list.map((c) => c.id)), title: empty(pack.languages), text: empty(pack.languages), counter: { type: 'hasTag', tag: '' }, weight: 1 }
    apply(list.length ? { type: 'insertAt', path: ['threats'], value: item } : { type: 'setAt', path: ['threats'], value: [item] })
  }
  return (
    <section className="panel">
      <h3>{t('mech.threats')}</h3>
      <p className="muted small">{t('mech.threatsHint')}</p>
      <ol className="editor-cards">
        {list.map((th, i) => (
          <li key={`${th.id}-${i}`} className="editor-card">
            <div className="row">
              <IdTagsWeight apply={apply} path={['threats', i]} item={th} editable={editable} />
              <ItemActions apply={apply} path={['threats']} index={i} length={list.length} editable={editable} dropIfEmpty />
            </div>
            <LocalizedFields pack={pack} apply={apply} editable={editable} path={['threats', i, 'title']} value={th.title} label={t('mech.title')} />
            <LocalizedFields pack={pack} apply={apply} editable={editable} path={['threats', i, 'text']} value={th.text} label={t('mech.text')} />
            <h4>{t('mech.counter')}</h4>
            <ConditionEditor pack={pack} value={th.counter} onChange={(c) => c && apply({ type: 'setAt', path: ['threats', i, 'counter'], value: c })} />
          </li>
        ))}
      </ol>
      {editable && <button type="button" onClick={add}>{t('mech.addThreat')}</button>}
    </section>
  )
}

export function FinaleSection({ pack, apply, editable }: Props) {
  const { t } = useTranslation()
  const f = pack.finale
  const keys = ['bunkerSurvived', 'bunkerDied', 'outsideSurvived', 'outsideDied'] as const
  return (
    <section className="panel">
      <h3>{t('mech.finale')}</h3>
      {!f ? (
        editable && (
          <button type="button" onClick={() => apply({ type: 'setAt', path: ['finale'], value: Object.fromEntries(keys.map((k) => [k, empty(pack.languages)])) })}>
            {t('mech.addFinale')}
          </button>
        )
      ) : (
        <>
          {keys.map((k) => (
            <LocalizedFields key={k} pack={pack} apply={apply} editable={editable} path={['finale', k]} value={f[k]} label={t(`mech.finaleKeys.${k}`)} multiline />
          ))}
          {editable && <button type="button" className="danger" onClick={() => apply({ type: 'setAt', path: ['finale'], value: undefined })}>{t('mech.removeFinale')}</button>}
        </>
      )}
    </section>
  )
}

const PARTICIPANTS = ['random', 'vote', 'volunteer', 'leader'] as const

export function EventsSection({ pack, apply, editable }: Props) {
  const { t } = useTranslation()
  const list = pack.events ?? []
  const add = () => {
    const item = {
      id: uniqueId('event', list.map((e) => e.id)),
      title: empty(pack.languages),
      text: empty(pack.languages),
      rounds: [2],
      participant: 'random',
      check: { type: 'chance', p: 0.5 },
      onSuccess: [],
      onFail: [],
      weight: 1,
    }
    apply(list.length ? { type: 'insertAt', path: ['events'], value: item } : { type: 'setAt', path: ['events'], value: [item] })
  }
  return (
    <section className="panel">
      <h3>{t('mech.events')}</h3>
      <p className="muted small">{t('mech.eventsHint')}</p>
      <ol className="editor-cards">
        {list.map((ev, i) => (
          <li key={`${ev.id}-${i}`} className="editor-card">
            <div className="row">
              <IdTagsWeight apply={apply} path={['events', i]} item={ev} editable={editable} />
              <ItemActions apply={apply} path={['events']} index={i} length={list.length} editable={editable} dropIfEmpty />
            </div>
            <LocalizedFields pack={pack} apply={apply} editable={editable} path={['events', i, 'title']} value={ev.title} label={t('mech.title')} />
            <LocalizedFields pack={pack} apply={apply} editable={editable} path={['events', i, 'text']} value={ev.text} label={t('mech.text')} multiline />
            <div className="row">
              <label className="field inline">
                <span>{t('mech.rounds')}</span>
                <input
                  value={ev.rounds.join(' ')}
                  onChange={(e) => apply({ type: 'setAt', path: ['events', i, 'rounds'], value: e.target.value.split(/[\s,]+/).filter(Boolean).map(Number) })}
                />
              </label>
              <label className="field inline">
                <span>{t('mech.participant')}</span>
                <select value={ev.participant} onChange={(e) => apply({ type: 'setAt', path: ['events', i, 'participant'], value: e.target.value })}>
                  {PARTICIPANTS.map((x) => <option key={x} value={x}>{t(`mech.participants.${x}`)}</option>)}
                </select>
              </label>
            </div>
            <h4>{t('mech.check')}</h4>
            <ConditionEditor pack={pack} value={ev.check} onChange={(c) => c && apply({ type: 'setAt', path: ['events', i, 'check'], value: c })} />
            <h4>{t('mech.onSuccess')}</h4>
            <EffectsEditor pack={pack} value={ev.onSuccess} onChange={(v) => apply({ type: 'setAt', path: ['events', i, 'onSuccess'], value: v })} />
            <LocalizedFields pack={pack} apply={apply} editable={editable} path={['events', i, 'successText']} value={ev.successText} label={t('mech.successText')} />
            <h4>{t('mech.onFail')}</h4>
            <EffectsEditor pack={pack} value={ev.onFail} onChange={(v) => apply({ type: 'setAt', path: ['events', i, 'onFail'], value: v })} />
            <LocalizedFields pack={pack} apply={apply} editable={editable} path={['events', i, 'failText']} value={ev.failText} label={t('mech.failText')} />
          </li>
        ))}
      </ol>
      {editable && <button type="button" onClick={add}>{t('mech.addEvent')}</button>}
    </section>
  )
}
