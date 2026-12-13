import { EditorScreen } from './editor/EditorScreen'
import { CreateLobbyScreen } from './screens/CreateLobbyScreen'
import { HomeScreen } from './screens/HomeScreen'
import { JoinScreen } from './screens/JoinScreen'
import { LobbyScreen } from './screens/LobbyScreen'
import { PacksScreen } from './screens/PacksScreen'
import { ProfileScreen } from './screens/ProfileScreen'
import { ScreenMode } from './screens/ScreenMode'
import { SettingsScreen } from './screens/SettingsScreen'
import { StubScreen } from './screens/StubScreen'
import { useNav } from './state/nav'

/**
 * desktop — окно приложения на ПК (меню, паки, создание лобби);
 * remote — браузер игрока, загрузивший интерфейс с хоста (сразу лобби);
 * screen — общий экран для ТВ.
 */
export type AppMode = 'desktop' | 'remote' | 'screen'

export function App({ mode = 'desktop' }: { mode?: AppMode }) {
  const screen = useNav((s) => s.screen)
  const go = useNav((s) => s.go)
  if (mode === 'remote') return <LobbyScreen />
  if (mode === 'screen') return <ScreenMode />
  switch (screen.name) {
    case 'home':
      return <HomeScreen />
    case 'settings':
      return <SettingsScreen />
    case 'profile':
      return <ProfileScreen />
    case 'packs':
      return <PacksScreen />
    case 'createLobby':
      return <CreateLobbyScreen />
    case 'join':
      return <JoinScreen />
    case 'lobby':
      return <LobbyScreen onExit={() => go({ name: 'home' })} onOtherAddress={() => go({ name: 'join' })} />
    case 'editor':
      return <EditorScreen key={screen.packId ?? 'new'} {...(screen.packId ? { packId: screen.packId } : {})} />
    case 'stub':
      return <StubScreen titleKey={screen.titleKey} stage={screen.stage} />
  }
}
