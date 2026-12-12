import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { ClientErrorReport } from '@shared/clientError'
import { App } from './App'
import { getBridge } from './bridge'
import { ErrorBoundary } from './errors/ErrorBoundary'
import { installGlobalErrorHandlers } from './errors/reporter'
import { initI18n } from './i18n'
import { useNav } from './state/nav'
import './styles.css'

function sendReport(report: ClientErrorReport) {
  const bridge = getBridge()
  if (bridge) bridge.reportError(report)
  else console.error('[client error]', report) // в браузере игрока отчёт пойдёт хосту по WebSocket (этап 3)
}

const errors = installGlobalErrorHandlers(window, sendReport)

void initI18n().then(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary
        onError={(err, componentStack) => errors.reportManual('react', err, { componentStack })}
        onReset={() => useNav.getState().go({ name: 'home' })}
      >
        <App />
      </ErrorBoundary>
    </StrictMode>,
  )
})
