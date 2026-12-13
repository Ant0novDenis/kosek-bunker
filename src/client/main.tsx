import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { ClientErrorReport } from '@shared/clientError'
import { App, type AppMode } from './App'
import { getBridge } from './bridge'
import { ErrorBoundary } from './errors/ErrorBoundary'
import { installGlobalErrorHandlers } from './errors/reporter'
import { initI18n } from './i18n'
import { getSession, sameOriginWsUrl } from './net/sessionStore'
import { useNav } from './state/nav'
import { Decor } from './profile/Decor'
import { FullscreenButton, installFullscreenHotkey } from './ui/fullscreen'
import { initLook } from './theme/lookStore'
import { GALLERY } from './theme/gallery'
import { initTheme, useTheme } from './theme/themeStore'
import './styles.css'

/** Окно приложения (есть мост) или браузер, открывший страницу хоста. */
function detectMode(): AppMode {
  if (getBridge()) return 'desktop'
  return location.pathname.startsWith('/screen') ? 'screen' : 'remote'
}

const mode = detectMode()

function sendReport(report: ClientErrorReport) {
  const bridge = getBridge()
  if (bridge) {
    bridge.reportError(report)
    return
  }
  // В браузере игрока — хосту по WebSocket (если соединение есть).
  if (!getSession().getState().send({ type: 'clientError', report })) console.error('[client error]', report)
}

const errors = installGlobalErrorHandlers(window, sendReport)
initTheme()
installFullscreenHotkey()
initLook(() => useTheme.getState().setCustom({ ...GALLERY.find((g) => g.id === 'orange')!.input }))

if (mode === 'remote') getSession().getState().connect(sameOriginWsUrl())
if (mode === 'screen') getSession().getState().connect(sameOriginWsUrl(), { screen: true })

void initI18n().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary
        onError={(err, componentStack) => errors.reportManual('react', err, { componentStack })}
        onReset={() => useNav.getState().go({ name: 'home' })}
      >
        <Decor />
        <div className="app-content">
          <App mode={mode} />
        </div>
        <FullscreenButton />
      </ErrorBoundary>
    </StrictMode>,
  )
})
