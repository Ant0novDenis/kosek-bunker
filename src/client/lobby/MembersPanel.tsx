import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { LobbyMemberView } from '@shared/protocol'
import { getSession, useSession } from '../net/sessionStore'
import { Avatar } from '../profile/Avatar'

/** Участники по ролям; хост управляет ролями, ведущим, исключением и правами. */
export function MembersPanel() {
  const { t } = useTranslation()
  const lobby = useSession((s) => s.lobby)!
  const you = useSession((s) => s.you)!
  const send = getSession().getState().send
  const [confirm, setConfirm] = useState<string | null>(null)
  const inLobby = lobby.phase === 'lobby'
  const leader = lobby.members.find((m) => m.role === 'leader')
  const players = lobby.members.filter((m) => m.role === 'player')
  const spectators = lobby.members.filter((m) => m.role === 'spectator')
  const amHost = you.isHost || (!inLobby && you.role === 'leader')
  const offlinePlayers = lobby.members.filter((m) => m.role === 'player' && !m.connected)

  const row = (m: LobbyMemberView) => {
    const me = m.id === you.memberId
    return (
      <li key={m.id} className={`member ${m.connected ? '' : 'offline'}`}>
        <span className={`dot ${m.connected ? 'on' : 'off'}`} aria-hidden="true" />
        <Avatar name={m.name} src={m.avatar} size={28} />
        <span className="member-name">{m.name}</span>
        {me && <span className="badge">{t('lobby.you')}</span>}
        {m.isHost && <span className="badge">{t('lobby.host')}</span>}
        {m.dummy && <span className="badge">{t('lobby.dummy')}</span>}
        {!m.connected && !m.dummy && <span className="badge warning">{t('lobby.offline')}</span>}
        {amHost && !me && (
          <span className="member-actions">
            {confirm === m.id ? (
              <>
                <span>{t('lobby.confirmKick', { name: m.name })}</span>
                <button className="danger" onClick={() => { send({ type: 'kickMember', member: m.id }); setConfirm(null) }}>{t('lobby.yes')}</button>
                <button onClick={() => setConfirm(null)}>{t('lobby.no')}</button>
              </>
            ) : (
              <>
                {inLobby && m.role !== 'leader' && (
                  <button onClick={() => send({ type: 'setRole', member: m.id, role: m.role === 'player' ? 'spectator' : 'player' })}>
                    {t(m.role === 'player' ? 'lobby.toSpectators' : 'lobby.toPlayers')}
                  </button>
                )}
                {m.role !== 'leader' && (inLobby || (lobby.settings.leaderMode && m.role === 'spectator')) && (
                  <button onClick={() => send({ type: 'setLeader', member: m.id })}>{t('lobby.makeLeader')}</button>
                )}
                {!inLobby && m.role === 'spectator' && offlinePlayers.length > 0 && (
                  <label className="bind">
                    <span>{t('lobby.bind')}</span>
                    <select value="" onChange={(e) => e.target.value && send({ type: 'bindMember', member: m.id, target: e.target.value })}>
                      <option value="">—</option>
                      {offlinePlayers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <button onClick={() => send({ type: 'transferHost', member: m.id })}>{t('lobby.makeHost')}</button>
                {m.role !== 'leader' || inLobby ? <button className="danger" onClick={() => setConfirm(m.id)}>{t('lobby.kick')}</button> : null}
              </>
            )}
          </span>
        )}
      </li>
    )
  }

  return (
    <section className="panel members">
      <h3>{t('lobby.leaderTitle')}</h3>
      {leader ? (
        <ul className="member-list">
          {row(leader)}
          {amHost && inLobby && (
            <li>
              <button onClick={() => send({ type: 'setLeader', member: null })}>{t('lobby.removeLeader')}</button>
            </li>
          )}
        </ul>
      ) : (
        <p className="muted small">{t('lobby.noLeader')}</p>
      )}
      <h3>{t('lobby.players', { count: players.length })}</h3>
      <ul className="member-list">{players.map(row)}</ul>
      {amHost && inLobby && (
        <button onClick={() => send({ type: 'addDummy' })} title={t('lobby.addDummyHint')}>
          {t('lobby.addDummy')}
        </button>
      )}
      <h3>{t('lobby.spectators', { count: spectators.length })}</h3>
      <ul className="member-list">{spectators.map(row)}</ul>
      {inLobby && you.role !== 'leader' && (
        <button onClick={() => send({ type: 'setRole', member: you.memberId, role: you.role === 'player' ? 'spectator' : 'player' })}>
          {t(you.role === 'player' ? 'lobby.iWatch' : 'lobby.iPlay')}
        </button>
      )}
    </section>
  )
}
