import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { UpdateCheckResult } from '@shared/ipc'
import { getBridge } from '../bridge'
import { checkUpdatesOnStart } from '../storage/prefs'
import { useNav } from '../state/nav'

type Available = Extract<UpdateCheckResult, { status: 'available' }>

/** Новая версия: номер, изменения; установить (установленная версия) или открыть релиз (портативная). */
function AvailableUpdate({ r, portable }: { r: Available; portable: boolean }) {
  const { t } = useTranslation()
  const updates = getBridge()?.updates
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const install = async () => {
    setBusy(true)
    setNote(t('updates.downloading'))
    const res = await updates!.install()
    setBusy(false)
    if (!res.ok) setNote(res.reason === 'inGame' ? t('updates.inGame') : res.reason === 'portable' ? t('updates.portable') : t('updates.installFailed', { reason: res.message ?? '' }))
  }
  return (
    <div className="update-available">
      <p className="strong">{t('updates.available', { version: r.latest })}</p>
      {r.notes && <pre className="update-notes">{r.notes}</pre>}
      <div className="row">
        {!portable && (
          <button className="primary" disabled={busy} onClick={() => void install()}>
            {t('updates.install')}
          </button>
        )}
        <button onClick={() => void updates!.openRelease(r.url)}>{t('updates.openRelease')}</button>
      </div>
      {note && <p className="muted small">{note}</p>}
    </div>
  )
}

function usePortable() {
  const [portable, setPortable] = useState(false)
  useEffect(() => {
    let alive = true
    void getBridge()?.getAppInfo().then((i) => alive && setPortable(!!i.portable))
    return () => {
      alive = false
    }
  }, [])
  return portable
}

/** Раздел «Обновления» в настройках. */
export function UpdatePanel() {
  const { t } = useTranslation()
  const updates = getBridge()?.updates
  const portable = usePortable()
  const [onStart, setOnStart] = useState(() => checkUpdatesOnStart.get())
  const [result, setResult] = useState<UpdateCheckResult | null>(null)
  const [checking, setChecking] = useState(false)
  if (!updates) return null
  const check = async () => {
    setChecking(true)
    setResult(null)
    setResult(await updates.check())
    setChecking(false)
  }
  return (
    <section className="panel">
      <h3>{t('updates.title')}</h3>
      <label className="chip">
        <input
          type="checkbox"
          checked={onStart}
          onChange={() => {
            checkUpdatesOnStart.set(!onStart)
            setOnStart(!onStart)
          }}
        />
        {t('updates.onStart')}
      </label>
      <div className="row">
        <button disabled={checking} onClick={() => void check()}>
          {checking ? t('updates.checking') : t('updates.check')}
        </button>
      </div>
      {result?.status === 'upToDate' && <p className="ok small">{t('updates.upToDate', { version: result.current })}</p>}
      {result?.status === 'failed' && <p className="muted small">{t(`updates.failed.${result.reason}`)}</p>}
      {result?.status === 'available' && <AvailableUpdate r={result} portable={portable} />}
    </section>
  )
}

let startupChecked = false
/** Для тестов: снова разрешить проверку при запуске. */
export const resetStartupCheck = () => {
  startupChecked = false
}

/** Проверка при запуске (один раз за запуск): баннер на главном экране, если вышла новая версия. */
export function UpdateBanner() {
  const { t } = useTranslation()
  const go = useNav((s) => s.go)
  const [r, setR] = useState<Available | null>(null)
  useEffect(() => {
    const updates = getBridge()?.updates
    if (!updates || startupChecked || !checkUpdatesOnStart.get()) return
    startupChecked = true
    let alive = true
    void updates.check().then((res) => alive && res.status === 'available' && setR(res))
    return () => {
      alive = false
    }
  }, [])
  if (!r) return null
  return (
    <section className="panel notice update-banner" role="status">
      <p className="strong">{t('updates.available', { version: r.latest })}</p>
      <button onClick={() => go({ name: 'settings' })}>{t('updates.details')}</button>
    </section>
  )
}
