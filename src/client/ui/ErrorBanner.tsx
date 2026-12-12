import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { useSession, getSession } from '../net/sessionStore'
import { translateError } from './translateError'

/** Последняя ошибка от хоста; исчезает сама через 6 секунд. */
export function ErrorBanner({ ignore = [] }: { ignore?: string[] }) {
  const { t } = useTranslation()
  const err = useSession((s) => s.lastError)
  useEffect(() => {
    if (!err) return
    const h = setTimeout(() => getSession().getState().clearError(), 6000)
    return () => clearTimeout(h)
  }, [err])
  if (!err || ignore.includes(err.code)) return null
  return (
    <div className="toast error" role="alert" onClick={() => getSession().getState().clearError()}>
      {translateError(t, err.code, err.params)}
    </div>
  )
}
