import { useNav } from './state/nav'
import { HomeScreen } from './screens/HomeScreen'
import { PacksScreen } from './screens/PacksScreen'
import { SettingsScreen } from './screens/SettingsScreen'
import { StubScreen } from './screens/StubScreen'

export function App() {
  const screen = useNav((s) => s.screen)
  switch (screen.name) {
    case 'home':
      return <HomeScreen />
    case 'settings':
      return <SettingsScreen />
    case 'packs':
      return <PacksScreen />
    case 'stub':
      return <StubScreen titleKey={screen.titleKey} stage={screen.stage} />
  }
}
