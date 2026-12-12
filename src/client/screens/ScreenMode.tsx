import { useSession } from '../net/sessionStore'

/** Общий экран для ТВ. Полный интерфейс — этап 6. */
export function ScreenMode() {
  const lobby = useSession((s) => s.lobby)
  const game = useSession((s) => s.game)
  return (
    <main className="screen wide">
      <h1>{lobby?.name ?? '…'}</h1>
      {game && <p className="muted">{game.phase}</p>}
    </main>
  )
}
