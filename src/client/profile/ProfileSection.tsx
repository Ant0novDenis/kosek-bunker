import { useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { lastNick } from '../storage/prefs'
import { Avatar } from './Avatar'
import { readAvatar, readBackground } from './image'
import { SKINS, useProfile } from './profileStore'

/** Профиль: аватар (виден всем), фон и декоративная тема (только на этом устройстве). */
export function ProfileSection() {
  const { t } = useTranslation()
  const { avatar, background, skin, set } = useProfile()
  const [error, setError] = useState('')

  const upload = (kind: 'avatar' | 'background') => async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    try {
      const url = kind === 'avatar' ? await readAvatar(file) : await readBackground(file)
      if (!set({ [kind]: url })) setError(t('profile.tooBig'))
    } catch {
      setError(t('profile.badImage'))
    }
  }

  return (
    <section className="panel profile">
      <h3>{t('profile.title')}</h3>
      <div className="row profile-avatar">
        <Avatar name={lastNick.get() || '?'} src={avatar || undefined} size={72} />
        <div className="stack">
          <label className="button-like">
            {t('profile.uploadAvatar')}
            <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={t('profile.uploadAvatar')} hidden onChange={(e) => void upload('avatar')(e)} />
          </label>
          {avatar && <button type="button" onClick={() => set({ avatar: '' })}>{t('profile.removeAvatar')}</button>}
          <span className="muted small">{t('profile.avatarHint')}</span>
        </div>
      </div>

      <h4>{t('profile.background')}</h4>
      <div className="row">
        {background && <span className="bg-thumb" style={{ backgroundImage: `url("${background}")` }} />}
        <label className="button-like">
          {t('profile.uploadBackground')}
          <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={t('profile.uploadBackground')} hidden onChange={(e) => void upload('background')(e)} />
        </label>
        {background && <button type="button" onClick={() => set({ background: '' })}>{t('profile.removeBackground')}</button>}
      </div>

      <h4>{t('profile.skin')}</h4>
      <p className="muted small">{t('profile.localHint')}</p>
      <div className="skin-grid" role="radiogroup" aria-label={t('profile.skin')}>
        {SKINS.map((s) => (
          <label key={s} className={`skin-option ${skin === s ? 'on' : ''}`}>
            <input type="radio" name="skin" checked={skin === s} onChange={() => set({ skin: s })} aria-label={t(`profile.skins.${s}`)} />
            <span className={`skin-preview preview-${s}`} aria-hidden="true" />
            <span>{t(`profile.skins.${s}`)}</span>
          </label>
        ))}
      </div>
      {error && <p className="notice error">{error}</p>}
    </section>
  )
}
