import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { PackIssue } from '@core/pack/issues'
import type { LocalizedText } from '@core/pack/types'
import type { PackList, PackSummary } from '@shared/packs'
import { getBridge, type PacksBridge } from '../bridge'
import { IssueList } from '../packs/IssueList'
import { useNav } from '../state/nav'
import { BackButton } from './BackButton'

export function PacksScreen() {
  const { t } = useTranslation()
  const bridge = getBridge()
  return (
    <main className="screen">
      <BackButton />
      <h2>{t('packs.title')}</h2>
      {bridge?.packs ? <PacksManager packs={bridge.packs} /> : <p className="muted">{t('packs.desktopOnly')}</p>}
    </main>
  )
}

type Notice = { kind: 'success' | 'error'; text: string; issues?: PackIssue[] }

export function localizedName(name: LocalizedText, lang: string, fallbackOrder: readonly string[] = []): string {
  return name[lang] ?? fallbackOrder.map((l) => name[l]).find(Boolean) ?? Object.values(name)[0] ?? ''
}

function PacksManager({ packs }: { packs: PacksBridge }) {
  const { t, i18n } = useTranslation()
  const [list, setList] = useState<PackList | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [replace, setReplace] = useState<{ token: string; id: string } | null>(null)
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const go = useNav((s) => s.go)

  const nameOf = (s: Pick<PackSummary, 'name' | 'languages'>) => localizedName(s.name, i18n.language, s.languages)

  const refresh = useCallback(async () => {
    setList(await packs.list())
  }, [packs])

  useEffect(() => {
    void refresh()
  }, [refresh])

  /** Выполнить действие с блокировкой кнопок и показом ошибки. */
  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    try {
      await fn()
    } catch (e) {
      setNotice({ kind: 'error', text: t('packs.actionFailed', { reason: e instanceof Error ? e.message : String(e) }) })
    } finally {
      setBusy(false)
    }
  }

  const doImport = (retry?: { token: string; replace: boolean }) =>
    run(async () => {
      setReplace(null)
      const r = await packs.importFile(retry)
      if (r.ok) {
        if ('summary' in r) {
          const text = r.replaced ? t('packs.replacedOk', { name: nameOf(r.summary) }) : t('packs.imported', { name: nameOf(r.summary) })
          setNotice({ kind: 'success', text, issues: r.issues })
          await refresh()
        }
        return
      }
      switch (r.reason) {
        case 'cancelled':
          return
        case 'invalid':
          setNotice({ kind: 'error', text: t('packs.importFailed'), issues: r.issues })
          return
        case 'exists':
          setNotice(null)
          if ('token' in r && r.token) setReplace({ token: r.token, id: r.id })
          return
        case 'builtIn':
          setNotice({ kind: 'error', text: t('packs.builtInConflict', { id: r.id }) })
          return
        case 'error':
          setNotice({ kind: 'error', text: t('packs.actionFailed', { reason: r.message }) })
          return
      }
    })

  const simple = <T extends object>(action: () => Promise<{ ok: true } & T | { ok: false; reason: 'cancelled' } | { ok: false; reason: 'error'; message: string }>, onOk: (r: T) => string) =>
    run(async () => {
      const r = await action()
      if (r.ok) {
        setNotice({ kind: 'success', text: onOk(r) })
        await refresh()
      } else if (r.reason === 'error') setNotice({ kind: 'error', text: t('packs.actionFailed', { reason: r.message }) })
    })

  const duplicate = (id: string) =>
    run(async () => {
      const r = await packs.duplicate(id)
      if (!r.ok) {
        if (r.reason === 'error') setNotice({ kind: 'error', text: t('packs.actionFailed', { reason: r.message }) })
        return
      }
      const fresh = await packs.list()
      setList(fresh)
      const copy = fresh.packs.find((p) => p.id === r.id)
      setNotice({ kind: 'success', text: t('packs.duplicated', { name: copy ? nameOf(copy) : r.id }) })
    })

  return (
    <>
      <section className="panel toolbar">
        <button className="primary" disabled={busy} onClick={() => void doImport()}>
          {t('packs.import')}
        </button>
        <button onClick={() => go({ name: 'editor' })}>{t('editor.newPack')}</button>
        <span className="muted small">{t('packs.importHint')}</span>
      </section>

      {replace && (
        <section className="panel notice warning" role="alertdialog">
          <p>{t('packs.exists', { id: replace.id })}</p>
          <div className="row">
            <button className="primary" disabled={busy} onClick={() => void doImport({ token: replace.token, replace: true })}>
              {t('packs.replace')}
            </button>
            <button onClick={() => setReplace(null)}>{t('packs.no')}</button>
          </div>
        </section>
      )}

      {notice && (
        <section className={`panel notice ${notice.kind}`} role="status">
          <p>{notice.text}</p>
          {notice.issues && notice.issues.length > 0 && <IssueList issues={notice.issues} />}
        </section>
      )}

      <ul className="pack-list">
        {list?.packs.map((p) => (
          <li key={p.id} className="panel pack-item">
            <div className="pack-head">
              <strong className="pack-name">{nameOf(p)}</strong>
              {p.builtIn && <span className="badge">{t('packs.builtIn')}</span>}
              {p.modified && <span className="badge accent">{t('packs.modified')}</span>}
              {p.warningCount > 0 && <span className="badge warning">{t('packs.warnings', { count: p.warningCount })}</span>}
            </div>
            <p className="muted small">
              {[t('packs.version', { version: p.version }), p.author && t('packs.by', { author: p.author }), p.id]
                .filter(Boolean)
                .join(' · ')}
            </p>
            <p className="small">{t('packs.stats', { categories: p.categoryCount, cards: p.cardCount })}</p>

            {confirmDelete === p.id ? (
              <div className="row confirm">
                <span>{t(p.builtIn ? 'packs.confirmRestore' : 'packs.confirmDelete', { name: nameOf(p) })}</span>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => {
                    setConfirmDelete(null)
                    void simple(() => packs.remove(p.id), () => t(p.builtIn ? 'packs.restored' : 'packs.deleted'))
                  }}
                >
                  {t('packs.yes')}
                </button>
                <button onClick={() => setConfirmDelete(null)}>{t('packs.no')}</button>
              </div>
            ) : (
              <div className="row">
                <button disabled={busy} onClick={() => void simple(() => packs.exportPack(p.id, 'xml'), (r) => t('packs.exported', { path: r.path }))}>
                  {t('packs.exportXml')}
                </button>
                <button disabled={busy} onClick={() => void simple(() => packs.exportPack(p.id, 'archive'), (r) => t('packs.exported', { path: r.path }))}>
                  {t('packs.exportArchive')}
                </button>
                <button disabled={busy} onClick={() => void duplicate(p.id)}>
                  {t('packs.duplicate')}
                </button>
                <button disabled={busy} onClick={() => go({ name: 'editor', packId: p.id })}>
                  {t('editor.edit')}
                </button>
                {p.modified && (
                  <button disabled={busy} onClick={() => setConfirmDelete(p.id)}>
                    {t('packs.restore')}
                  </button>
                )}
                {!p.builtIn && (
                  <button className="danger" disabled={busy} onClick={() => setConfirmDelete(p.id)}>
                    {t('packs.delete')}
                  </button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>

      {list && list.broken.length > 0 && (
        <section className="panel">
          <h3>{t('packs.brokenTitle')}</h3>
          <ul className="broken-list">
            {list.broken.map((b) => (
              <li key={b.file}>
                <code>{b.file}</code>
                <IssueList issues={b.issues.slice(0, 3)} />
                <button disabled={busy} onClick={() => void simple(() => packs.removeBroken(b.file), () => t('packs.deleted'))}>
                  {t('packs.deleteFile')}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
