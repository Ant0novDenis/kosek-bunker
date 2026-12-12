import { useTranslation } from 'react-i18next'
import { LANGUAGES, isLanguage } from '@shared/i18n/language'
import { setLanguage } from '../i18n'
import { SoundSection } from '../sound/SoundSection'
import { ThemeSection } from '../theme/ThemeSection'

/** Настройки этого устройства: язык, тема, звук (и в окне приложения, и на телефоне). */
export function DeviceSettings() {
  const { t, i18n } = useTranslation()
  return (
    <>
      <section className="panel">
        <label className="field">
          <span>{t('settings.language')}</span>
          <select value={i18n.language} onChange={(e) => isLanguage(e.target.value) && void setLanguage(e.target.value)}>
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {t(`settings.languages.${l}`)}
              </option>
            ))}
          </select>
        </label>
      </section>
      <ThemeSection />
      <SoundSection />
    </>
  )
}
