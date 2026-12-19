import { HomeScreenTip } from '../lobby/HomeScreenTip'
import { useTranslation } from 'react-i18next'
import { GameScreen } from '../game/GameScreen'
import { ConnectionBanner } from '../lobby/ConnectionBanner'
import { InvitePanel } from '../lobby/InvitePanel'
import { JoinForm } from '../lobby/JoinForm'
import { MembersPanel } from '../lobby/MembersPanel'
import { SettingsPanel } from '../lobby/SettingsPanel'
import { getSession, useSession } from '../net/sessionStore'
import { useAvatarSync } from '../profile/useAvatarSync'
import { translateError } from '../ui/translateError'
import { ErrorBanner } from '../ui/ErrorBanner'
import { DeviceSettings } from '../ui/DeviceSettings'
import { useState } from 'react'

/** Лобби и партия. `onExit` — выход в меню (в десктопе); в браузере телефона выхода нет. */
export function LobbyScreen({ onExit, onOtherAddress }: { onExit?: () => void; onOtherAddress?: () => void }) {
  const { t } = useTranslation()
  const lobby = useSession((s) => s.lobby)
  const you = useSession((s) => s.you)
  const isHostWindow = useSession((s) => s.isHostWindow)
  useAvatarSync()
  const [showSettings, setShowSettings] = useState(false)
  const leave = onExit
    ? () => {
        getSession().getState().disconnect()
        onExit()
      }
    : undefined

  return (
    <main className="screen wide">
      <button className="gear" aria-label={t('settings.title')} aria-expanded={showSettings} onClick={() => setShowSettings((v) => !v)}>
        ⚙
      </button>
      {showSettings && (
        <div className="device-settings">
          <DeviceSettings />
        </div>
      )}
      <ConnectionBanner {...(onOtherAddress ? { onOtherAddress } : {})} {...(leave ? { onLeave: leave } : {})} />
      <ErrorBanner ignore={you ? [] : ['nickTaken']} />
      {!lobby ? null : !you ? (
        <>
          <JoinForm />
          {!isHostWindow && <HomeScreenTip />}
        </>
      ) : lobby.phase === 'game' ? (
        <GameScreen />
      ) : (
        <>
          <header className="lobby-header">
            <h2>{lobby.name}</h2>
            {leave && <button onClick={leave}>{t('conn.leave')}</button>}
          </header>
          <div className="lobby-grid">
            <div>
              <MembersPanel />
              {isHostWindow ? <InvitePanel /> : <HomeScreenTip />}
            </div>
            <div>
              <SettingsPanel />
              {(you.isHost || you.role === 'leader') && (
                <section className="panel start">
                  <button
                    className="primary big"
                    disabled={!lobby.canStart.ok}
                    onClick={() => getSession().getState().send({ type: 'start' })}
                  >
                    {t('lobby.start')}
                  </button>
                  {!lobby.canStart.ok && (
                    <p className="muted small">
                      {t(`lobby.cannotStart.${lobby.canStart.code}`, {
                        ...lobby.canStart.params,
                        defaultValue: translateError(t, lobby.canStart.code, lobby.canStart.params),
                      })}
                    </p>
                  )}
                </section>
              )}
            </div>
          </div>
        </>
      )}
    </main>
  )
}
