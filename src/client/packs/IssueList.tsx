import { useTranslation } from 'react-i18next'
import type { PackIssue } from '@core/pack/issues'
import { formatIssue } from './formatIssue'

const MAX_SHOWN = 50

/** Список проблем пака: сначала ошибки, затем предупреждения. */
export function IssueList({ issues, onSelect }: { issues: readonly PackIssue[]; onSelect?: (issue: PackIssue) => void }) {
  const { t } = useTranslation()
  const groups = [
    { key: 'error' as const, title: t('packs.issuesErrors'), items: issues.filter((i) => i.severity === 'error') },
    { key: 'warning' as const, title: t('packs.issuesWarnings'), items: issues.filter((i) => i.severity === 'warning') },
  ].filter((g) => g.items.length > 0)

  return (
    <div className="issues">
      {groups.map((g) => (
        <section key={g.key} className={`issues-group ${g.key}`}>
          <h4>
            {g.title} ({g.items.length})
          </h4>
          <ul>
            {g.items.slice(0, MAX_SHOWN).map((issue, idx) => {
              const f = formatIssue(issue, t)
              return (
                <li key={idx} className={`issue ${f.severity}`}>
                  {onSelect && (
                    <button className="issue-go" onClick={() => onSelect(issue)}>
                      {t('editor.goTo')}
                    </button>
                  )}
                  {f.location && <span className="issue-location">{f.location}</span>}
                  <span className="issue-message">{f.message}</span>
                  {(f.where || f.path) && (
                    <span className="issue-where muted small">
                      {[f.where, f.path && <code key="p">{f.path}</code>].filter(Boolean).reduce<React.ReactNode[]>(
                        (acc, part, i) => (i ? [...acc, ' · ', part] : [part]),
                        [],
                      )}
                    </span>
                  )}
                </li>
              )
            })}
          </ul>
          {g.items.length > MAX_SHOWN && <p className="muted small">{t('packs.moreIssues', { count: g.items.length - MAX_SHOWN })}</p>}
        </section>
      ))}
    </div>
  )
}
