/** Бот-игрок для сквозных тестов: сам открывает карты, заканчивает ход и голосует. */
import type { GameView } from '../../src/core/game/view'
import type { ServerMessage } from '../../src/shared/protocol'

export interface Bot {
  name: string
  id(): string | undefined
  view(): GameView | undefined
  close(): void
}

export async function startBot(url: string, name: string): Promise<Bot> {
  const ws = new WebSocket(url)
  let memberId: string | undefined
  let view: GameView | undefined
  let lastStep = -1
  const send = (m: unknown) => ws.send(JSON.stringify(m))
  ws.addEventListener('message', (e) => {
    const msg = JSON.parse(String(e.data)) as ServerMessage
    if (msg.type === 'welcome' && msg.memberId) memberId = msg.memberId
    if (msg.type !== 'state' || !msg.game) return
    view = msg.game
    const g = msg.game
    const me = g.players.find((p) => p.id === memberId)
    if (!me || me.status !== 'alive') return
    const stepKey = g.step * 1000 + g.log.length
    if (stepKey === lastStep) return
    lastStep = stepKey
    if (g.phase === 'turns' && g.turn && g.turn.speaker === memberId) {
      const unrevealed = me.cards.filter((c) => !c.revealed)
      const must = g.turn.must[0]
      const pick = must ? unrevealed.find((c) => c.category === must) : g.turn.free > 0 ? unrevealed[0] : undefined
      if (pick) send({ type: 'action', action: { type: 'reveal', slot: pick.slot } })
      else send({ type: 'action', action: { type: 'endTurn' } })
    } else if (g.phase === 'justification' && g.turn?.speaker === memberId) {
      send({ type: 'action', action: { type: 'endTurn' } })
    } else if ((g.phase === 'voting' || g.phase === 'revote') && g.vote && g.vote.myVote == null) {
      const target = g.vote.candidates.find((c) => c !== memberId)
      if (target) send({ type: 'action', action: { type: 'vote', target } })
    }
  })
  await new Promise<void>((res, rej) => {
    ws.addEventListener('open', () => res())
    ws.addEventListener('error', () => rej(new Error(`bot ${name}: connection failed`)))
  })
  send({ type: 'hello', protocol: 1 })
  send({ type: 'join', name, role: 'player' })
  return { name, id: () => memberId, view: () => view, close: () => ws.close() }
}
