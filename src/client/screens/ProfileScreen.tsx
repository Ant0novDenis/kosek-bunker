import { ProfileSection } from '../profile/ProfileSection'
import { BackButton } from './BackButton'

export function ProfileScreen() {
  return (
    <main className="screen">
      <BackButton />
      <ProfileSection />
    </main>
  )
}
