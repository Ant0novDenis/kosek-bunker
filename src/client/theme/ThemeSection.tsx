import { useState, type ChangeEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { contrastWarnings, derivePalette, type ThemeInput } from '@shared/theme/palette'
import { GALLERY } from './gallery'
import { LOOKS, useLook } from './lookStore'
import { exportTheme, parseThemeFile, type ThemeMode } from './themeSettings'
import { useTheme } from './themeStore'

const MODES: ThemeMode[] = ['system', 'light', 'dark', 'custom']

function ColorField({ label, value, onChange, optional, enabled, onToggle }: {
  label: string
  value: string
  onChange: (v: string) => void
  optional?: boolean
  enabled?: boolean
  onToggle?: (on: boolean) => void
}) {
  return (
    <label className="color-field">
      {optional && <input type="checkbox" checked={!!enabled} onChange={(e) => onToggle?.(e.target.checked)} aria-label={label} />}
      <input type="color" value={value} disabled={optional && !enabled} onChange={(e) => onChange(e.target.value)} />
      <span>{label}</span>
    </label>
  )
}

/** Выбор темы и редактор своей темы (2–4 цвета). */
export function ThemeSection() {
  const { t } = useTranslation()
  const theme = useTheme()
  const { look, setLook } = useLook()
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const c = theme.custom
  const palette = derivePalette(c)
  const warnings = contrastWarnings(palette)
  const patch = (p: Partial<ThemeInput>) => {
    const next: ThemeInput = { ...c, ...p }
    for (const k of ['surface', 'text'] as const) if (next[k] === undefined) delete next[k]
    theme.setCustom(next)
  }

  const download = (n: string, input: ThemeInput) => {
    const url = URL.createObjectURL(new Blob([exportTheme(n, input)], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = `${n}.theme.json`
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const r = parseThemeFile(await file.text())
      theme.importTheme(r.name, r.input)
      setNote(t('theme.imported', { name: r.name }))
    } catch {
      setNote(t('theme.importFailed'))
    }
  }

  return (
    <section className="panel theme-section">
      <h3>{t('theme.look.title')}</h3>
      <div className="segmented" role="radiogroup">
        {LOOKS.map((l) => (
          <label key={l} className={look === l ? 'on' : ''}>
            <input
              type="radio"
              name="look"
              checked={look === l}
              onChange={() => {
                setLook(l)
                if (l === 'classic') theme.setCustom({ ...GALLERY.find((g) => g.id === 'orange')!.input })
              }}
            />
            {t(`theme.look.${l}`)}
          </label>
        ))}
      </div>
      <p className="muted small">{t('theme.look.hint')}</p>
      <h3>{t('theme.title')}</h3>
      <div className="segmented" role="radiogroup">
        {MODES.map((m) => (
          <label key={m} className={theme.mode === m ? 'on' : ''}>
            <input type="radio" name="theme-mode" checked={theme.mode === m} onChange={() => theme.setMode(m)} />
            {t(`theme.mode.${m}`)}
          </label>
        ))}
      </div>

      <h4>{t('theme.gallery.title')}</h4>
      <p className="muted small">{t('theme.gallery.hint')}</p>
      <div className="palette-gallery">
        {GALLERY.map((g) => {
          const p = derivePalette(g.input)
          const on = theme.mode === 'custom' && c.bg === g.input.bg && c.accent === g.input.accent
          return (
            <button key={g.id} type="button" className={`palette-card ${on ? 'on' : ''}`} style={{ background: p.bg, color: p.text, borderColor: on ? p.accent : p.border }} onClick={() => theme.setCustom({ ...g.input })}>
              <span className="palette-strip">
                <span style={{ background: p.surface }} />
                <span style={{ background: p.accent }} />
                <span style={{ background: p.text }} />
              </span>
              <span data-palette={g.id}>{t(`theme.gallery.${g.id}`)}</span>
            </button>
          )
        })}
      </div>

      {theme.mode === 'custom' && (
        <div className="custom-theme">
          <p className="muted small">{t('theme.customHint')}</p>
          <div className="row">
            <ColorField label={t('theme.bg')} value={c.bg} onChange={(v) => patch({ bg: v })} />
            <ColorField label={t('theme.accent')} value={c.accent} onChange={(v) => patch({ accent: v })} />
            <ColorField label={t('theme.surface')} value={c.surface ?? palette.surface} optional enabled={!!c.surface} onToggle={(on) => patch({ surface: on ? palette.surface : undefined })} onChange={(v) => patch({ surface: v })} />
            <ColorField label={t('theme.text')} value={c.text ?? palette.text} optional enabled={!!c.text} onToggle={(on) => patch({ text: on ? palette.text : undefined })} onChange={(v) => patch({ text: v })} />
          </div>
          <div className="theme-preview" style={{ background: palette.bg, color: palette.text, borderColor: palette.border }}>
            <div style={{ background: palette.surface, borderColor: palette.border }} className="theme-preview-card">
              <strong>{t('theme.previewTitle')}</strong>
              <span style={{ color: palette.muted }}>{t('theme.previewMuted')}</span>
              <span className="theme-preview-btn" style={{ background: palette.accent, color: palette.accentText }}>
                {t('theme.previewButton')}
              </span>
            </div>
          </div>
          {warnings.length > 0 && (
            <p className="notice warning small" role="status">
              {t('theme.lowContrast', { pairs: warnings.map((w) => `${t(`theme.pair.${w.pair.replace('/', '_')}`)} ${w.ratio}:1`).join(', ') })}
            </p>
          )}
          <div className="row">
            <input placeholder={t('theme.name')} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
            <button
              disabled={!name.trim()}
              onClick={() => {
                theme.saveCustom(name.trim())
                setNote(t('theme.saved', { name: name.trim() }))
                setName('')
              }}
            >
              {t('theme.save')}
            </button>
            <button onClick={() => download(name.trim() || 'theme', c)}>{t('theme.export')}</button>
            <label className="file-button">
              {t('theme.import')}
              <input type="file" accept=".json,application/json" onChange={(e) => void importFile(e)} />
            </label>
          </div>
        </div>
      )}

      {theme.saved.length > 0 && (
        <ul className="saved-themes">
          {theme.saved.map((s) => {
            const p = derivePalette(s.input)
            return (
              <li key={s.name} className="row">
                <span className="swatch" style={{ background: p.bg, borderColor: p.border }}>
                  <span style={{ background: p.accent }} />
                </span>
                <span>{s.name}</span>
                <button onClick={() => theme.useSaved(s.name)}>{t('theme.apply')}</button>
                <button onClick={() => download(s.name, s.input)}>{t('theme.export')}</button>
                <button className="danger" onClick={() => theme.removeSaved(s.name)}>
                  {t('theme.delete')}
                </button>
              </li>
            )
          })}
        </ul>
      )}
      {note && <p className="muted small">{note}</p>}
    </section>
  )
}
