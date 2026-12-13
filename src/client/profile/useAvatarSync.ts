import { useEffect } from 'react'
import { getSession, useSession } from '../net/sessionStore'
import { useProfile } from './profileStore'

/** Если аватар в профиле отличается от того, что видит лобби, — досылаем его. */
export function useAvatarSync() {
  const avatar = useProfile((s) => s.avatar)
  const mine = useSession((s) => {
    const id = s.you?.memberId
    if (!id || !s.lobby) return undefined
    const m = s.lobby.members.find((x) => x.id === id)
    return m ? (m.avatar ?? '') : undefined
  })
  useEffect(() => {
    if (mine === undefined || mine === avatar) return
    getSession().getState().send({ type: 'updateProfile', avatar: avatar || null })
  }, [mine, avatar])
}
