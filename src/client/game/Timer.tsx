import { useSession } from '../net/sessionStore'
import { secondsLeft } from './gameText'
import { useNow } from './useNow'

export function Timer({ deadline }: { deadline?: number }) {
  const offset = useSession((s) => s.serverOffset)
  const now = useNow()
  const left = secondsLeft(deadline, now, offset)
  if (left === undefined) return null
  const mm = Math.floor(left / 60)
  const ss = String(left % 60).padStart(2, '0')
  return (
    <span className={`timer ${left <= 10 ? 'urgent' : ''}`} role="timer" aria-live="off">
      {mm}:{ss}
    </span>
  )
}
