import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { createSetting } from '../storage/localSettings'

type Platform = 'ios' | 'android' | 'desktop'

export function platformOf(ua: string): Platform {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios'
  if (/Android/i.test(ua)) return 'android'
  return 'desktop'
}

const hidden = () => createSetting(localStorage, 'kb.homeTipHidden', false, (v: unknown): v is boolean => typeof v === 'boolean')

/**
 * Подсказка на телефоне: как добавить игру на экран «Домой» (иконка, запуск без адресной строки).
 * Не показывается на компьютере и если игра уже открыта с экрана «Домой».
 */
export function HomeScreenTip({
  userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '',
  standalone = typeof matchMedia !== 'undefined' && matchMedia('(display-mode: standalone)').matches,
}: { userAgent?: string; standalone?: boolean }) {
  const { t } = useTranslation()
  const [off, setOff] = useState(() => hidden().get())
  const platform = platformOf(userAgent)
  if (off || standalone || platform === 'desktop') return null
  return (
    <details className="panel home-tip">
      <summary>{t('homeTip.title')}</summary>
      <p className="small">{t(`homeTip.${platform}`)}</p>
      <p className="muted small">{t('homeTip.note')}</p>
      <button
        onClick={() => {
          hidden().set(true)
          setOff(true)
        }}
      >
        {t('homeTip.hide')}
      </button>
    </details>
  )
}
