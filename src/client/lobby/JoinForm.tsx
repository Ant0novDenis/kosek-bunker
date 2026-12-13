import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { getSession, useSession } from '../net/sessionStore'
import { useProfile } from '../profile/profileStore'
import { lastNick } from '../storage/prefs'

/** Ввод ника (подставлен последний введённый) и выбор «играть/смотреть». */
export function JoinForm() {
  const { t } = useTranslation()
  const lobby = useSession((s) => s.lobby)!
  const err = useSession((s) => s.lastError)
  const [nick, setNick] = useState(() => lastNick.get())
  const inGame = lobby.phase === 'game'
  const [role, setRole] = useState<'player' | 'spectator'>('player')

  const join = (name: string) => {
    lastNick.set(name.trim())
    getSession().getState().clearError()
    const avatar = useProfile.getState().avatar
    getSession().getState().send({ type: 'join', name, role: inGame ? 'spectator' : role, ...(avatar ? { avatar } : {}) })
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    join(nick)
  }
  const suggestion = err?.code === 'nickTaken' ? String(err.params?.suggestion ?? '') : ''

  return (
    <form className="panel join-form" onSubmit={submit}>
      <h2>{t('joinForm.title', { name: lobby.name })}</h2>
      <label className="field">
        <span>{t('joinForm.nick')}</span>
        <input value={nick} onChange={(e) => setNick(e.target.value)} maxLength={40} autoFocus autoComplete="nickname" />
      </label>
      {inGame ? (
        <p className="muted small">{t('joinForm.inGameWatchOnly')}</p>
      ) : (
        <div className="segmented" role="radiogroup">
          {(['player', 'spectator'] as const).map((r) => (
            <label key={r} className={role === r ? 'on' : ''}>
              <input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} />
              {t(r === 'player' ? 'joinForm.play' : 'joinForm.watch')}
            </label>
          ))}
        </div>
      )}
      {suggestion && (
        <p className="notice warning">
          {t('joinForm.takeSuggestion', { suggestion })}{' '}
          <button
            type="button"
            onClick={() => {
              setNick(suggestion)
              join(suggestion)
            }}
          >
            {suggestion}
          </button>
        </p>
      )}
      <button className="primary" type="submit" disabled={!nick.trim()}>
        {t('joinForm.submit')}
      </button>
    </form>
  )
}
