import { Component, type ErrorInfo, type ReactNode } from 'react'
import { Translation } from 'react-i18next'

interface Props {
  children: ReactNode
  onError: (err: unknown, componentStack: string) => void
  onReset?: () => void
}

/** Ловит ошибки отрисовки: отправляет их в лог и показывает экран «Что-то пошло не так». */
export class ErrorBoundary extends Component<Props, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override componentDidCatch(error: unknown, info: ErrorInfo) {
    this.props.onError(error, info.componentStack ?? '')
  }

  override render() {
    if (!this.state.failed) return this.props.children
    return (
      <Translation>
        {(t) => (
          <main className="screen">
            <h2>{t('errors.crashTitle')}</h2>
            <p className="muted">{t('errors.crashText')}</p>
            <button
              onClick={() => {
                this.props.onReset?.()
                this.setState({ failed: false })
              }}
            >
              {t('errors.toMenu')}
            </button>
          </main>
        )}
      </Translation>
    )
  }
}
