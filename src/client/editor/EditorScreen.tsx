import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { commit, createHistory, newPack, pruneEmptyTranslations, redo, undo, uniqueId, type EditOp, type History, type TextTarget } from '@core/editor/editor'
import { dealHands } from '@core/game/deal'
import { createRng, seedRng } from '@core/game/rng'
import type { PackIssue } from '@core/pack/issues'
import type { Pack } from '@core/pack/types'
import { renderLocalized } from '@core/pack/textTemplate'
import { validatePack } from '@core/pack/validate'
import { getBridge } from '../bridge'
import { IssueList } from '../packs/IssueList'
import { BackButton } from '../screens/BackButton'
import { ConditionEditor } from './ConditionEditor'
import { EditLangContext } from './editLang'
import { ActionCardsSection, BunkerSection, CatastrophesSection, EventsSection, FinaleSection, ThreatsSection } from './MechanicsSections'
import { useNav } from '../state/nav'
import { createSetting } from '../storage/localSettings'

type Section = 'catastrophes' | 'bunker' | 'actions' | 'threats' | 'finale' | 'events'
type Selection = { kind: 'pack' } | { kind: 'category'; index: number; card?: number } | { kind: Section }

const draftKey = (id: string) => `kb.editorDraft.${id}`
const isPack = (v: unknown): v is Pack => typeof v === 'object' && v !== null && 'categories' in v
const draftSetting = (id: string) => createSetting<Pack | null>(localStorage, draftKey(id), null, (v): v is Pack | null => v === null || isPack(v))

/** Редактор пака v1: свойства, категории, карты. */
export function EditorScreen({ packId }: { packId?: string }) {
  const { t, i18n } = useTranslation()
  const [editLangChoice, setEditLang] = useState<string | null>(null)
  const bridge = getBridge()
  const go = useNav((s) => s.go)
  const [history, setHistory] = useState<History | null>(null)
  const [savedId, setSavedId] = useState<string | undefined>(packId)
  const [selection, setSelection] = useState<Selection>({ kind: 'pack' })
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)
  const [draft, setDraft] = useState<Pack | null>(null)
  const [preview, setPreview] = useState<{ category: string; text: string }[] | null>(null)
  const [builtIn, setBuiltIn] = useState(false)
  const cardRefs = useRef(new Map<string, HTMLElement>())
  const key = packId ?? 'new'

  useEffect(() => {
    let alive = true
    // Открыли другой пак (например, только что сделанную копию) — сохранять под его id.
    setSavedId(packId)
    setSelection({ kind: 'pack' })
    void (async () => {
      const list = await bridge?.packs.list()
      const pack = packId ? await bridge?.packs.get(packId) : newPack(uniqueId('my-pack', list?.packs.map((p) => p.id) ?? []), [i18n.language === 'en' ? 'en' : 'ru'])
      if (!alive || !pack) return
      setBuiltIn(!!packId && !!list?.packs.find((p) => p.id === packId)?.builtIn)
      setHistory(createHistory(pack))
      const saved = draftSetting(key).get()
      if (saved && JSON.stringify(saved) !== JSON.stringify(pack)) setDraft(saved)
    })()
    return () => {
      alive = false
    }
  }, [bridge, packId, key]) // eslint-disable-line react-hooks/exhaustive-deps -- язык нового пака берём на момент открытия

  const apply = useCallback((op: EditOp) => setHistory((h) => (h ? commit(h, op) : h)), [])
  const pack = history?.present

  // Черновик — после каждого изменения.
  useEffect(() => {
    if (history && history.past.length > 0) draftSetting(key).set(history.present)
  }, [history, key])

  // Ctrl+Z / Ctrl+Y вне полей ввода (в полях — родная отмена браузера).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT')) return
      if (!(e.ctrlKey || e.metaKey)) return
      const k = e.key.toLowerCase()
      if (k === 'z' && !e.shiftKey) setHistory((h) => (h ? undo(h) : h))
      else if (k === 'y' || (k === 'z' && e.shiftKey)) setHistory((h) => (h ? redo(h) : h))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const issues = useMemo<PackIssue[]>(() => (pack ? validatePack(pruneEmptyTranslations(pack)).issues : []), [pack])
  const errors = issues.filter((i) => i.severity === 'error').length

  if (!bridge) return <main className="screen"><BackButton /><p className="muted">{t('packs.desktopOnly')}</p></main>
  if (!pack || !history) return <main className="screen"><BackButton /><p className="muted">…</p></main>

  const save = async () => {
    const r = await bridge.packs.save(pruneEmptyTranslations(pack), savedId)
    if (r.ok) {
      draftSetting(key).set(null)
      setSavedId(pack.id)
      setNotice({ kind: 'success', text: t('editor.saved') })
    } else if ('reason' in r && r.reason === 'invalid') setNotice({ kind: 'error', text: t('editor.saveInvalid') })
    else if ('reason' in r && (r.reason === 'builtIn' || r.reason === 'exists')) setNotice({ kind: 'error', text: t(`editor.save_${r.reason}`, { id: r.id }) })
    else if ('message' in r) setNotice({ kind: 'error', text: t('packs.actionFailed', { reason: r.message }) })
  }

  const langs = pack.languages
  const editLang = editLangChoice && langs.includes(editLangChoice) ? editLangChoice : langs.includes(i18n.language) ? i18n.language : langs[0]!
  const testCharacter = () => {
    try {
      const cats = pack.categories.map((c) => c.id)
      const { hands } = dealHands(pack, cats, ['preview'], createRng(seedRng(Math.floor(Math.random() * 2 ** 31))))
      setPreview(
        hands['preview']!.map((d) => {
          const c = pack.categories.find((x) => x.id === d.category)!
          const card = c.cards.find((k) => k.id === d.card)!
          const text = renderLocalized(card.text, d.rolls)
          return { category: c.name[editLang] || c.name[pack.languages[0]!] || c.id, text: text[editLang] || text[pack.languages[0]!] || card.id }
        }),
      )
    } catch {
      setPreview(null)
      setNotice({ kind: 'error', text: t('editor.previewFailed') })
    }
  }

  const goToIssue = (issue: PackIssue) => {
    const [root, ci, sub, ki] = issue.path
    if (root === 'categories' && typeof ci === 'number') {
      const card = sub === 'cards' && typeof ki === 'number' ? ki : undefined
      setSelection({ kind: 'category', index: ci, ...(card !== undefined ? { card } : {}) })
      if (card !== undefined) setTimeout(() => cardRefs.current.get(`${ci}:${card}`)?.scrollIntoView({ block: 'center' }), 0)
    } else if (root === 'catastrophes') setSelection({ kind: 'catastrophes' })
    else if (root === 'bunker') setSelection({ kind: 'bunker' })
    else if (root === 'actionCards') setSelection({ kind: 'actions' })
    else if (root === 'threats') setSelection({ kind: 'threats' })
    else if (root === 'finale') setSelection({ kind: 'finale' })
    else if (root === 'events') setSelection({ kind: 'events' })
    else setSelection({ kind: 'pack' })
  }

  const textInputs = (target: TextTarget, value: Record<string, string> | undefined, label: string, multiline = false) => (
    <div className="lang-inputs">
      {[editLang].map((l) => (
        <label key={l} className="field">
          <span>{label}</span>
          {multiline ? (
            <textarea value={value?.[l] ?? ''} rows={2} onChange={(e) => apply({ type: 'setText', target, lang: l, value: e.target.value })} />
          ) : (
            <input value={value?.[l] ?? ''} onChange={(e) => apply({ type: 'setText', target, lang: l, value: e.target.value })} />
          )}
        </label>
      ))}
    </div>
  )

  const sel = selection.kind === 'category' ? pack.categories[selection.index] : undefined
  const editable = true
  const copyAndEdit = async () => {
    const r = await bridge.packs.duplicate(pack.id)
    if (r.ok) go({ name: 'editor', packId: r.id })
    else if (r.reason === 'error') setNotice({ kind: 'error', text: t('packs.actionFailed', { reason: r.message }) })
  }

  return (
    <main className="screen wide editor">
      <header className="editor-bar">
        <button className="back-button" onClick={() => go({ name: 'packs' })}>
          <span aria-hidden="true">←</span> {t('editor.toPacks')}
        </button>
        <strong className="editor-title">{pack.name[langs[0]!] || pack.id}</strong>
        <div className="row">
          {langs.length > 1 && (
            <label className="field inline">
              <span>{t('editor.editLang')}</span>
              <select value={editLang} onChange={(e) => setEditLang(e.target.value)}>
                {langs.map((l) => (
                  <option key={l} value={l}>
                    {l.toUpperCase()}
                  </option>
                ))}
              </select>
            </label>
          )}
          {editable && <button disabled={history.past.length === 0} onClick={() => setHistory(undo(history))}>{t('editor.undo')}</button>}
          {editable && <button disabled={history.future.length === 0} onClick={() => setHistory(redo(history))}>{t('editor.redo')}</button>}
          <button onClick={testCharacter}>{t('editor.testCharacter')}</button>
          {editable && <button className="primary" disabled={errors > 0} onClick={() => void save()}>{t('editor.save')}</button>}
        </div>
      </header>
      {builtIn && (
        <section className="panel notice warning">
          <p>{t('editor.builtInEdit')}</p>
          <button onClick={() => void copyAndEdit()}>{t('editor.copyOnly')}</button>
        </section>
      )}

      {draft && (
        <section className="panel notice warning" role="alertdialog">
          <p>{t('editor.draftFound')}</p>
          <div className="row">
            <button className="primary" onClick={() => { setHistory({ past: [pack], present: draft, future: [] }); setDraft(null) }}>{t('editor.restoreDraft')}</button>
            <button onClick={() => { draftSetting(key).set(null); setDraft(null) }}>{t('editor.discardDraft')}</button>
          </div>
        </section>
      )}
      {notice && <section className={`panel notice ${notice.kind}`} role="status"><p>{notice.text}</p></section>}
      {preview && (
        <section className="panel preview">
          <h3>{t('editor.testCharacter')}</h3>
          <ul className="card-list compact">
            {preview.map((p, i) => (
              <li key={i} className="card-row revealed"><span className="card-cat">{p.category}</span><span className="card-text">{p.text}</span></li>
            ))}
          </ul>
        </section>
      )}

      <div className="editor-grid">
        <nav className="panel editor-tree" aria-label={t('editor.structure')}>
          <button className={`tree-item ${selection.kind === 'pack' ? 'on' : ''}`} onClick={() => setSelection({ kind: 'pack' })}>{t('editor.packProps')}</button>
          <h4>{t('mech.heading')}</h4>
          {([
            ['catastrophes', t('mech.catastrophes'), pack.catastrophes?.length ?? 0],
            ['bunker', t('mech.bunker'), pack.bunker?.cards.length ?? 0],
            ['actions', t('mech.actionCards'), pack.actionCards?.length ?? 0],
            ['threats', t('mech.threats'), pack.threats?.length ?? 0],
            ['finale', t('mech.finale'), pack.finale ? 1 : 0],
            ['events', t('mech.events'), pack.events?.length ?? 0],
          ] as const).map(([kind, label, count]) => (
            <button key={kind} className={`tree-item ${selection.kind === kind ? 'on' : ''}`} onClick={() => setSelection({ kind })}>
              {label} <span className="muted small">{count}</span>
            </button>
          ))}
          <h4>{t('editor.categories')}</h4>
          <ul>
            {pack.categories.map((c, i) => (
              <li key={`${c.id}-${i}`} className="row">
                <button className={`tree-item ${selection.kind === 'category' && selection.index === i ? 'on' : ''}`} onClick={() => setSelection({ kind: 'category', index: i })}>
                  {c.name[langs[0]!] || c.id} <span className="muted small">{c.cards.length}</span>
                </button>
                {editable && <button aria-label={t('editor.moveUp')} disabled={i === 0} onClick={() => apply({ type: 'moveCategory', index: i, to: i - 1 })}>↑</button>}
                {editable && <button aria-label={t('editor.moveDown')} disabled={i === pack.categories.length - 1} onClick={() => apply({ type: 'moveCategory', index: i, to: i + 1 })}>↓</button>}
              </li>
            ))}
          </ul>
          {editable && <button onClick={() => { apply({ type: 'addCategory' }); setSelection({ kind: 'category', index: pack.categories.length }) }}>{t('editor.addCategory')}</button>}
        </nav>

        <EditLangContext.Provider value={editLang}>
        <fieldset className="editor-main">
          {selection.kind === 'pack' && (
            <section className="panel">
              <h3>{t('editor.packProps')}</h3>
              <div className="row">
                <label className="field"><span>{t('editor.id')}</span><input value={pack.id} disabled={builtIn} title={builtIn ? t('editor.builtInId') : undefined} onChange={(e) => apply({ type: 'setMeta', patch: { id: e.target.value } })} /></label>
                <label className="field"><span>{t('editor.version')}</span><input value={pack.version} onChange={(e) => apply({ type: 'setMeta', patch: { version: e.target.value } })} /></label>
                <label className="field"><span>{t('editor.author')}</span><input value={pack.author ?? ''} onChange={(e) => apply({ type: 'setMeta', patch: { author: e.target.value || undefined } })} /></label>
                <label className="field"><span>{t('editor.languages')}</span><input value={langs.join(' ')} onChange={(e) => apply({ type: 'setMeta', patch: { languages: e.target.value.split(/[\s,]+/).filter(Boolean) } })} /></label>
              </div>
              {textInputs({ kind: 'packName' }, pack.name, t('editor.name'))}
              {textInputs({ kind: 'packDescription' }, pack.description, t('editor.description'), true)}
            </section>
          )}

          {sel && selection.kind === 'category' && (
            <section className="panel">
              <div className="row editor-cat-head">
                <h3>{sel.name[langs[0]!] || sel.id}</h3>
                {editable && <button className="danger" onClick={() => { apply({ type: 'removeCategory', index: selection.index }); setSelection({ kind: 'pack' }) }}>{t('editor.removeCategory')}</button>}
              </div>
              <div className="row">
                <label className="field"><span>{t('editor.id')}</span><input value={sel.id} onChange={(e) => apply({ type: 'updateCategory', index: selection.index, patch: { id: e.target.value } })} /></label>
                <label className="field"><span>{t('editor.perPlayer')}</span><input type="number" min={1} max={5} value={sel.perPlayer} onChange={(e) => apply({ type: 'updateCategory', index: selection.index, patch: { perPlayer: Number(e.target.value) } })} /></label>
                <label className="chip"><input type="checkbox" checked={sel.firstRound} onChange={(e) => apply({ type: 'updateCategory', index: selection.index, patch: { firstRound: e.target.checked } })} />{t('editor.firstRound')}</label>
              </div>
              {textInputs({ kind: 'categoryName', category: selection.index }, sel.name, t('editor.categoryName'))}

              <h4>{t('editor.cards', { count: sel.cards.length })}</h4>
              <p className="muted small">{t('editor.weightHint')}</p>
              <p className="muted small">{t('editor.rangeHint')}</p>
              <ol className="editor-cards">
                {sel.cards.map((card, ki) => (
                  <li
                    key={`${card.id}-${ki}`}
                    ref={(el) => { if (el) cardRefs.current.set(`${selection.index}:${ki}`, el); else cardRefs.current.delete(`${selection.index}:${ki}`) }}
                    className={`editor-card ${selection.card === ki ? 'focus' : ''}`}
                  >
                    <div className="row">
                      <label className="field"><span>{t('editor.id')}</span><input value={card.id} onChange={(e) => apply({ type: 'updateCard', category: selection.index, index: ki, patch: { id: e.target.value } })} /></label>
                      <label className="field"><span>{t('editor.tags')}</span><input value={card.tags.join(' ')} onChange={(e) => apply({ type: 'updateCard', category: selection.index, index: ki, patch: { tags: e.target.value.split(/\s+/).filter(Boolean) } })} /></label>
                      <label className="field"><span>{t('editor.weight')}</span><input type="number" min={0.1} max={100} step={0.1} value={card.weight} onChange={(e) => apply({ type: 'updateCard', category: selection.index, index: ki, patch: { weight: Number(e.target.value) } })} /></label>
                      {editable && <span className="row editor-card-actions">
                        <button aria-label={t('editor.moveUp')} disabled={ki === 0} onClick={() => apply({ type: 'moveCard', category: selection.index, index: ki, to: ki - 1 })}>↑</button>
                        <button aria-label={t('editor.moveDown')} disabled={ki === sel.cards.length - 1} onClick={() => apply({ type: 'moveCard', category: selection.index, index: ki, to: ki + 1 })}>↓</button>
                        <button className="danger" aria-label={t('editor.removeCard')} onClick={() => apply({ type: 'removeCard', category: selection.index, index: ki })}>✕</button>
                      </span>}
                    </div>
                    {textInputs({ kind: 'cardText', category: selection.index, index: ki }, card.text, t('editor.cardText'))}
                    <details className="requires" open={!!card.requires}>
                      <summary>{t('editor.requires')}</summary>
                      <p className="muted small">{t('editor.requiresHint')}</p>
                      <ConditionEditor
                        pack={pack}
                        value={card.requires}
                        onChange={(c) => apply({ type: 'setAt', path: ['categories', selection.index, 'cards', ki, 'requires'], value: c })}
                      />
                    </details>
                  </li>
                ))}
              </ol>
              {editable && <button onClick={() => apply({ type: 'addCard', category: selection.index })}>{t('editor.addCard')}</button>}
            </section>
          )}
          {selection.kind === 'catastrophes' && <CatastrophesSection pack={pack} apply={apply} editable={editable} />}
          {selection.kind === 'bunker' && <BunkerSection pack={pack} apply={apply} editable={editable} />}
          {selection.kind === 'actions' && <ActionCardsSection pack={pack} apply={apply} editable={editable} />}
          {selection.kind === 'threats' && <ThreatsSection pack={pack} apply={apply} editable={editable} />}
          {selection.kind === 'finale' && <FinaleSection pack={pack} apply={apply} editable={editable} />}
          {selection.kind === 'events' && <EventsSection pack={pack} apply={apply} editable={editable} />}
        </fieldset>
        </EditLangContext.Provider>
      </div>

      <section className="panel editor-issues">
        <h3>{errors > 0 ? t('editor.checkErrors', { count: errors }) : t('editor.checkOk')}</h3>
        <IssueList issues={issues} onSelect={goToIssue} />
      </section>
    </main>
  )
}
