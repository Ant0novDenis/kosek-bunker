import { useTranslation } from 'react-i18next'
import { ProfileSection } from '../profile/ProfileSection'
import { BackButton } from './BackButton'

export function ProfileScreen() {
  const { t } = useTranslation()
  return (
    <main className="screen">
      <BackButton />
      <h2>{t('profile.title')}</h2>
      <ProfileSection />
    </main>
  )
}
