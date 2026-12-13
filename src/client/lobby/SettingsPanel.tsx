import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { GameSettings } from '@core/game/settings'
import type { SettingsPreset } from '@shared/host'
import { getBridge } from '../bridge'
import { getSession, useSession } from '../net/sessionStore'
import { localizedName } from '../screens/PacksScreen'

type Patch = Record<string, unknown>
const DEFAULT_TIMERS = { speech: 60, discussion: 180, justification: 30, voting: 60 }

/** Число, которое отправляется по уходу фокуса или Enter (не на каждую цифру). */
function NumberField(props: { label: string; suffix?: string; value: number; min: number; max: number; disabled: boolean; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(props.value))
  useEffect(() => setText(String(props.value)), [props.value])
  const commit = () => {
    const v = Math.round(Number(text))
    if (Number.isFinite(v) && v >= props.min && v <= props.max && v !== props.value) props.onCommit(v)
    else setText(String(props.value))
  }
  return (
    <label className="field inline">
      <span>{props.label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={props.min}
        max={props.max}
        value={text}
        disabled={props.disabled}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === 'Enter' && commit()}
      />
      {props.suffix && <span>{props.suffix}</span>}
    </label>
  )
}

export function SettingsPanel() {
  const { t, i18n } = useTranslation()
  const lobby = useSession((s) => s.lobby)!
  const you = useSession((s) => s.you)!
  const isHostWindow = useSession((s) => s.isHostWindow)
  const s = lobby.settings
  const editable = lobby.phase === 'lobby' && (you.isHost || you.role === 'leader')
  const patch = (p: Patch) => getSession().getState().send({ type: 'updateSettings', patch: p })
  const pack = lobby.packs.find((p) => p.id === s.packId)
  const hasLeader = lobby.members.some((m) => m.role === 'leader')
  const players = lobby.members.filter((m) => m.role === 'player').length
  const timersOn = Object.values(s.timers).some((v) => v > 0)

  const allCats = pack?.categories.map((c) => c.id) ?? []
  const activeCats = s.categories ?? allCats
  const toggleCat = (id: string) => {
    const next = activeCats.includes(id) ? activeCats.filter((c) => c !== id) : allCats.filter((c) => c === id || activeCats.includes(c))
    patch({ categories: next.length === allCats.length ? null : next })
  }

  return (
    <section className="panel settings">
      <h3>{t('gs.title')}</h3>
      {!editable && lobby.phase === 'lobby' && <p className="muted small">{t('gs.readOnly')}</p>}
      <fieldset disabled={!editable}>
        <label className="field">
          <span>{t('gs.pack')}</span>
          <select value={s.packId} onChange={(e) => patch({ packId: e.target.value, categories: null })}>
            {lobby.packs.map((p) => (
              <option key={p.id} value={p.id}>
                {localizedName(p.name, i18n.language, p.languages)} · {p.cardCount}
              </option>
            ))}
          </select>
        </label>

        {pack && (
          <div className="field">
            <span>{t('gs.categories')}</span>
            <div className="chips">
              {pack.categories.map((c) => (
                <label key={c.id} className={`chip ${activeCats.includes(c.id) ? 'on' : ''}`}>
                  <input type="checkbox" checked={activeCats.includes(c.id)} onChange={() => toggleCat(c.id)} />
                  {localizedName(c.name, i18n.language, pack.languages)}
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="row">
          {(['seats', 'rounds'] as const).map((key) => {
            const auto = s[key] === undefined
            const autoValue = key === 'seats' ? Math.max(1, Math.floor(players / 2)) : Math.max(1, Math.min(5, players - Math.floor(players / 2)))
            return (
              <div key={key} className="field inline">
                <span>{t(`gs.${key}`)}</span>
                <label className="chip">
                  <input type="checkbox" checked={auto} onChange={() => patch({ [key]: auto ? autoValue : null })} />
                  {t('gs.auto')}
                </label>
                {!auto && (
                  <NumberField label="" value={s[key]!} min={1} max={key === 'seats' ? 15 : 10} disabled={!editable} onCommit={(v) => patch({ [key]: v })} />
                )}
              </div>
            )
          })}
        </div>

        <div className="field">
          <label className="chip">
            <input
              type="checkbox"
              checked={timersOn}
              onChange={() => patch({ timers: timersOn ? { speech: 0, discussion: 0, justification: 0, voting: 0 } : DEFAULT_TIMERS })}
            />
            {t('gs.timersToggle')}
          </label>
          {timersOn && (
            <>
              <span className="muted small">{t('gs.timers')}</span>
              <div className="row">
                {(['speech', 'discussion', 'justification', 'voting'] as const).map((k) => (
                  <NumberField key={k} label={t(`gs.${k}`)} value={s.timers[k]} min={0} max={3600} disabled={!editable} onCommit={(v) => patch({ timers: { [k]: v } })} />
                ))}
              </div>
            </>
          )}
        </div>

        <label className="field">
          <span>{t('gs.votingMode')}</span>
          <select value={s.votingMode} onChange={(e) => patch({ votingMode: e.target.value })}>
            <option value="open">{t('gs.open')}</option>
            <option value="anonymous">{t('gs.anonymous')}</option>
          </select>
        </label>

        <NumberField label={t('gs.quietRounds')} value={s.quietRounds} min={0} max={5} disabled={!editable} onCommit={(v) => patch({ quietRounds: v })} />
        <p className="muted small">{t('gs.quietRoundsHint')}</p>

        <label className="field">
          <span>{t('gs.tieRule')}</span>
          <select value={s.tieRule} onChange={(e) => patch({ tieRule: e.target.value })}>
            <option value="all">{t('gs.tieAll')}</option>
            <option value="none">{t('gs.tieNone')}</option>
            <option value="leader">
              {t(hasLeader ? 'gs.tieLeader' : 'gs.tieHost')}
            </option>
          </select>
        </label>

        <div className="row">
          <label className="chip">
            <input type="checkbox" checked={s.actionCards.enabled} onChange={() => patch({ actionCards: { enabled: !s.actionCards.enabled } })} />
            {t('gs.actionCards')}
          </label>
          {s.actionCards.enabled && (
            <NumberField label={t('gs.perPlayerPrefix')} suffix={t('gs.perPlayerSuffix')} value={s.actionCards.perPlayer} min={0} max={5} disabled={!editable} onCommit={(v) => patch({ actionCards: { perPlayer: v } })} />
          )}
          <label className="chip">
            <input type="checkbox" checked={s.threats} onChange={() => patch({ threats: !s.threats })} />
            {t('gs.threats')}
          </label>
          <label className="chip">
            <input type="checkbox" checked={s.events} onChange={() => patch({ events: !s.events })} />
            {t('gs.events')}
          </label>
        </div>

        <NumberField label={t('gs.disconnectedWait')} value={s.disconnectedVoteWait} min={0} max={3600} disabled={!editable} onCommit={(v) => patch({ disconnectedVoteWait: v })} />
        <p className="muted small">{t('gs.disconnectedWaitHint')}</p>
      </fieldset>

      {editable && isHostWindow && getBridge()?.presets && <Presets settings={s} onLoad={(p) => patch(p)} />}
    </section>
  )
}

function Presets({ settings, onLoad }: { settings: GameSettings; onLoad: (p: Patch) => void }) {
  const { t } = useTranslation()
  const bridge = getBridge()!
  const [list, setList] = useState<SettingsPreset[]>([])
  const [selected, setSelected] = useState('')
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const refresh = () => void bridge.presets.list().then(setList)
  useEffect(refresh, [bridge])

  const save = async () => {
    const { leaderMode: _lm, ...rest } = settings
    const r = await bridge.presets.save({ name: name.trim(), settings: rest })
    if (r.ok) {
      setNote(t('gs.presetSaved', { name: name.trim() }))
      setName('')
      refresh()
    } else setNote(r.message ?? '')
  }

  return (
    <div className="presets">
      <h4>{t('gs.presets')}</h4>
      <p className="muted small">{t('gs.presetsHint')}</p>
      <div className="row">
        <select value={selected} onChange={(e) => setSelected(e.target.value)}>
          <option value="">—</option>
          {list.map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
        <button disabled={!selected} onClick={() => onLoad(list.find((p) => p.name === selected)!.settings as Patch)}>
          {t('gs.presetLoad')}
        </button>
        <button
          disabled={!selected}
          onClick={() => {
            void bridge.presets.remove(selected).then(refresh)
            setSelected('')
          }}
        >
          {t('gs.presetDelete')}
        </button>
      </div>
      <div className="row">
        <input placeholder={t('gs.presetName')} value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
        <button disabled={!name.trim()} onClick={() => void save()}>
          {t('gs.presetSave')}
        </button>
      </div>
      {note && <p className="muted small">{note}</p>}
    </div>
  )
}
