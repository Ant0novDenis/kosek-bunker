import { useTranslation } from 'react-i18next'
import { BackButton } from './BackButton'

export function StubScreen({ titleKey, stage }: { titleKey: string; stage: number }) {
  const { t } = useTranslation()
  return (
    <main className="screen">
      <BackButton />
      <h2>{t(titleKey)}</h2>
      <p className="muted">{t('common.comingSoon', { stage })}</p>
    </main>
  )
}
