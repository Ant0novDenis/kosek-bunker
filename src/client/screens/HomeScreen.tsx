import { useTranslation } from 'react-i18next'
import { useNav, type Screen } from '../state/nav'

const ITEMS: { key: string; target: Screen }[] = [
  { key: 'menu.createLobby', target: { name: 'stub', titleKey: 'menu.createLobby', stage: 3 } },
  { key: 'menu.join', target: { name: 'stub', titleKey: 'menu.join', stage: 3 } },
  { key: 'menu.packs', target: { name: 'stub', titleKey: 'menu.packs', stage: 1 } },
  { key: 'menu.settings', target: { name: 'settings' } },
]

export function HomeScreen() {
  const { t } = useTranslation()
  const go = useNav((s) => s.go)
  return (
    <main className="screen home">
      <header className="home-header">
        <h1>{t('app.title')}</h1>
        <p className="muted">{t('app.tagline')}</p>
      </header>
      <nav className="menu">
        {ITEMS.map((item) => (
          <button key={item.key} className="menu-button" onClick={() => go(item.target)}>
            {t(item.key)}
          </button>
        ))}
      </nav>
    </main>
  )
}
