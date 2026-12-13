import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

/** Войти в полноэкранный режим или выйти из него (в окне приложения и в браузере телефона). */
export async function toggleFullscreen(): Promise<void> {
  try {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  } catch {
    /* браузер не разрешил (например, iPhone) — просто ничего не делаем */
  }
}

/** F11 — переключить полноэкранный режим. Возвращает функцию снятия обработчика. */
export function installFullscreenHotkey(): () => void {
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'F11') return
    e.preventDefault()
    void toggleFullscreen()
  }
  window.addEventListener('keydown', onKey)
  return () => window.removeEventListener('keydown', onKey)
}

function useIsFullscreen() {
  const [on, setOn] = useState(() => typeof document !== 'undefined' && !!document.fullscreenElement)
  useEffect(() => {
    const update = () => setOn(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  return on
}

export function FullscreenButton() {
  const { t } = useTranslation()
  const on = useIsFullscreen()
  const label = t(on ? 'fullscreen.exit' : 'fullscreen.enter')
  return (
    <button type="button" className="fullscreen-toggle" aria-label={label} title={`${label} (F11)`} onClick={() => void toggleFullscreen()}>
      {on ? '🗗' : '⛶'}
    </button>
  )
}
