import { useTranslation } from 'react-i18next'
import { useNav, type Screen } from '../state/nav'
import { UpdateBanner } from '../system/UpdatePanel'

const ITEMS: { key: string; target: Screen }[] = [
  { key: 'menu.createLobby', target: { name: 'createLobby' } },
  { key: 'menu.join', target: { name: 'join' } },
  { key: 'menu.packs', target: { name: 'packs' } },
  { key: 'menu.profile', target: { name: 'profile' } },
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
      <UpdateBanner />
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
