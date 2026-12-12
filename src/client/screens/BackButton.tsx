import { useTranslation } from 'react-i18next'
import { useNav } from '../state/nav'

export function BackButton() {
  const { t } = useTranslation()
  const go = useNav((s) => s.go)
  return (
    <button className="back-button" onClick={() => go({ name: 'home' })}>
      <span aria-hidden="true">←</span> {t('common.back')}
    </button>
  )
}
