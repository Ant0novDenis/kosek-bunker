// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act as rtlAct, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act, actionPack, gamePack, HOST, LEADER, newGame, P, playTurns, speaker, voteAll, alive, useTestPack } from '@core/game/testkit'
import type { GameState } from '@core/game/types'
import { viewFor, type Viewer } from '@core/game/view'
import { GameSettingsSchema } from '@core/game/settings'
import type { LobbyView, MemberRole } from '@shared/protocol'
import { initI18n } from '../i18n'
import type { WebSocketLike } from '../net/connection'
import { createSessionStore } from '../net/session'
import { setSessionStore } from '../net/sessionStore'
import { GameScreen } from './GameScreen'
import { useLook } from '../theme/lookStore'

class WS implements WebSocketLike {
  static last: WS
  readyState = 1
  sent: { type: string; action?: unknown }[] = []
  onopen: WebSocketLike['onopen'] = null
  onclose: WebSocketLike['onclose'] = null
  onmessage: WebSocketLike['onmessage'] = null
  onerror: WebSocketLike['onerror'] = null
  constructor() {
    WS.last = this
  }
  send(d: string) {
    this.sent.push(JSON.parse(d))
  }
  close() {}
}
let pack = gamePack()
const lastAction = () => [...WS.last.sent].reverse().find((m) => m.type === 'action')?.action

function show(state: GameState, viewer: Viewer, you: { memberId: string; role?: MemberRole; isHost?: boolean }) {
  const lobby: LobbyView = {
    name: 'L',
    phase: 'game',
    members: state.players.map((p) => ({ id: p.id, name: p.name, role: 'player', isHost: p.id === 'p1', connected: true })),
    settings: GameSettingsSchema.parse({}),
    packs: [],
    canStart: { ok: false, code: 'inGame' },
  }
  rtlAct(() =>
    WS.last.onmessage?.({
      data: JSON.stringify({
        type: 'state',
        lobby,
        game: viewFor(state, viewer, pack),
        you: { role: 'player', isHost: false, ...you },
        serverNow: Date.now(),
      }),
    }),
  )
}

beforeEach(async () => {
  await initI18n('ru')
  const store = createSessionStore({ storage: localStorage, createSocket: () => new WS() })
  setSessionStore(store)
  store.getState().connect('ws://h:1/ws')
  rtlAct(() => WS.last.onopen?.({}))
})
afterEach(cleanup)

describe('GameScreen', () => {
  it('мой ход: обязательная профессия, кнопки «Открыть», «Закончить ход» после раскрытий', () => {
    let s = act(newGame(4), HOST, { type: 'next' })
    const me = speaker(s)
    render(<GameScreen />)
    show(s, { kind: 'player', id: me }, { memberId: me })
    expect(screen.getByText('Ваш ход: откройте карты и расскажите о себе')).toBeTruthy()
    expect(screen.getByText('Обязательно откройте: Профессия')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Закончить ход' }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.click(screen.getAllByRole('button', { name: 'Открыть' })[1]!)
    expect(lastAction()).toEqual({ type: 'reveal', slot: 1 })
    s = act(s, P(me), { type: 'reveal', slot: 1 })
    s = act(s, P(me), { type: 'reveal', slot: 0 })
    show(s, { kind: 'player', id: me }, { memberId: me })
    fireEvent.click(screen.getByRole('button', { name: 'Закончить ход' }))
    expect(lastAction()).toEqual({ type: 'endTurn' })
  })

  it('чужой ход: «Говорит …»; хост может завершить ход за игрока', () => {
    const s = act(newGame(4), HOST, { type: 'next' })
    const other = s.turn!.order.find((id) => id !== 'p1')!
    const s2 = speaker(s) === 'p1' ? act(s, P('p1'), { type: 'reveal', slot: 1 }) : s
    void s2
    render(<GameScreen />)
    const watcher = speaker(s) === 'p1' ? other : 'p1'
    show(s, { kind: 'player', id: watcher }, { memberId: watcher, isHost: true })
    expect(screen.getByText(`Говорит ${s.players.find((p) => p.id === speaker(s))!.name}`)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Завершить ход за игрока' }))
    expect(lastAction()).toEqual({ type: 'next' })
  })

  it('голосование: нельзя за себя, свой голос отмечен, можно отозвать', () => {
    let s = act(newGame(4), HOST, { type: 'next' })
    s = playTurns(s)
    s = act(s, HOST, { type: 'next' })
    s = act(s, P('p2'), { type: 'vote', target: 'p3' })
    render(<GameScreen />)
    show(s, { kind: 'player', id: 'p2' }, { memberId: 'p2' })
    const grid = document.querySelector('.vote-grid') as HTMLElement
    expect(within(grid).queryByRole('button', { name: /Игрок 2/ })).toBeNull()
    expect(grid.querySelector('.vote-btn.on')!.textContent).toBe('Игрок 3 · ваш голос')
    fireEvent.click(within(grid).getByRole('button', { name: 'Игрок 4' }))
    expect(lastAction()).toEqual({ type: 'vote', target: 'p4' })
    fireEvent.click(screen.getByRole('button', { name: 'Отозвать голос' }))
    expect(lastAction()).toEqual({ type: 'vote', target: null })
    expect(screen.getByText('Проголосовали: 1 из 4')).toBeTruthy()
  })

  it('итоги раунда: кто изгнан и сколько голосов', () => {
    let s = act(newGame(4), HOST, { type: 'next' })
    s = playTurns(s)
    s = act(s, HOST, { type: 'next' })
    s = voteAll(s, (v) => (v === 'p3' ? 'p4' : 'p3'))
    render(<GameScreen />)
    show(s, { kind: 'spectator' }, { memberId: 'x', role: 'spectator' })
    expect(within(document.querySelector('.phase') as HTMLElement).getByText('Изгнаны: Игрок 3')).toBeTruthy()
    expect(screen.getByText('Вы смотрите партию')).toBeTruthy()
    expect(document.querySelector('.result-counts')!.textContent).toContain('Игрок 3 — 3')
  })

  it('ведущий видит все карты и может заменить карту игрока', () => {
    const s = newGame(4, { leaderMode: true })
    render(<GameScreen />)
    show(s, { kind: 'leader' }, { memberId: 'L', role: 'leader' })
    const replace = screen.getAllByLabelText('Заменить…')[1] as HTMLSelectElement
    fireEvent.change(replace, { target: { value: 'prof20' } })
    expect(lastAction()).toEqual({ type: 'editCard', player: 'p1', slot: 1, card: 'prof20' })
    fireEvent.click(screen.getAllByRole('button', { name: 'Открыть' })[0]!)
    expect(lastAction()).toEqual({ type: 'setRevealed', player: 'p1', slot: 0, revealed: true })
    void LEADER
  })

  it('таймер показывает оставшееся время', () => {
    const s = act(newGame(4), HOST, { type: 'next' }, Date.now())
    render(<GameScreen />)
    show(s, { kind: 'spectator' }, { memberId: 'x', role: 'spectator' })
    expect(screen.getByRole('timer').textContent).toMatch(/^[01]:\d\d$/)
  })

  it('конец партии: кто попал в бункер; хост возвращает в лобби', () => {
    let s = newGame(4)
    for (let r = 0; r < 2; r++) {
      s = act(s, HOST, { type: 'next' })
      s = playTurns(s)
      s = act(s, HOST, { type: 'next' })
      const target = alive(s)[0]!
      s = voteAll(s, (v, c) => (v === target ? c.find((x) => x !== target)! : target))
    }
    s = act(s, HOST, { type: 'next' })
    render(<GameScreen />)
    show(s, { kind: 'player', id: 'p1' }, { memberId: 'p1', isHost: true })
    expect(screen.getByText(/^В бункер попали:/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Вернуться в лобби' }))
    expect(WS.last.sent.at(-1)).toEqual({ type: 'backToLobby' })
  })
})

describe('GameScreen: карты действий и финал', () => {
  it('карта с выбором цели применяется только после выбора цели', () => {
    pack = actionPack()
    let s = newGame(4, { actionCards: { enabled: true, perPlayer: 2 } }, 1, pack)
    s.players[0]!.actions = [{ id: 'swap', used: false }, { id: 'shield', used: false }]
    useTestPack(pack)
    s = act(s, HOST, { type: 'next' })
    render(<GameScreen />)
    show(s, { kind: 'player', id: 'p1' }, { memberId: 'p1' })
    const panel = document.querySelector('.actions') as HTMLElement
    const [useSwap, useShield] = within(panel).getAllByRole('button', { name: 'Применить' }) as HTMLButtonElement[]
    expect(useSwap!.disabled).toBe(true) // цель не выбрана
    expect(useShield!.disabled).toBe(true) // щит — только в голосовании
    fireEvent.change(within(panel).getByLabelText('На кого'), { target: { value: 'p3' } })
    expect(useSwap!.disabled).toBe(false)
    fireEvent.click(useSwap!)
    expect(lastAction()).toEqual({ type: 'useAction', index: 0, target: 'p3' })
    useTestPack(gamePack())
    pack = gamePack()
  })

  it('финал: угрозы и истории выживания', () => {
    pack = actionPack()
    useTestPack(pack)
    let s = newGame(4, { actionCards: { enabled: false, perPlayer: 0 } }, 3, pack)
    for (let guard = 0; guard < 50 && s.phase !== 'final'; guard++) {
      if (s.phase === 'turns') s = playTurns(s)
      else if (s.phase === 'voting') {
        const target = alive(s)[0]!
        s = voteAll(s, (v, c) => (v === target ? c.find((x) => x !== target)! : target))
      } else s = act(s, HOST, { type: 'next' })
    }
    render(<GameScreen />)
    show(s, { kind: 'player', id: 'p1' }, { memberId: 'p1', isHost: true })
    expect(screen.getByText('Финал: справятся ли выжившие?')).toBeTruthy()
    expect(screen.getAllByText(/справились|не справились/).length).toBeGreaterThan(0)
    expect(screen.getByText(/Бункер (выжил|погиб)/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'К итогам' }))
    expect(lastAction()).toEqual({ type: 'next' })
    useTestPack(gamePack())
    pack = gamePack()
  })
})

describe('окно вступления', () => {
  it('хост пишет подводку и показывает всем; затем «Начать игру»', () => {
    const s = newGame(4)
    render(<GameScreen />)
    show(s, { kind: 'player', id: 'p1' }, { memberId: 'p1', isHost: true })
    const dlg = screen.getByRole('dialog', { name: 'Что случилось' })
    fireEvent.change(within(dlg).getByLabelText('Подводка для игроков'), { target: { value: 'Сирены выли всю ночь' } })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Показать всем' }))
    expect(lastAction()).toEqual({ type: 'setIntro', text: 'Сирены выли всю ночь' })
    fireEvent.click(within(dlg).getByRole('button', { name: 'Начать игру' }))
    expect(lastAction()).toEqual({ type: 'next' })
  })

  it('игрок видит катастрофу, бункер и подводку; окно можно свернуть и открыть снова', () => {
    const s = act(newGame(4), HOST, { type: 'setIntro', text: 'Сирены выли всю ночь' })
    render(<GameScreen />)
    show(s, { kind: 'player', id: 'p2' }, { memberId: 'p2' })
    const dlg = screen.getByRole('dialog', { name: 'Что случилось' })
    expect(within(dlg).getByText('Сирены выли всю ночь')).toBeTruthy()
    expect(within(dlg).queryByLabelText('Подводка для игроков')).toBeNull()
    expect(within(dlg).getByText('Ждём, когда начнут игру…')).toBeTruthy()
    fireEvent.click(within(dlg).getByRole('button', { name: 'Свернуть' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Что случилось' }))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('после вступления окна нет', () => {
    const s = act(newGame(4), HOST, { type: 'next' })
    render(<GameScreen />)
    show(s, { kind: 'player', id: 'p2' }, { memberId: 'p2' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('раунд без голосования', () => {
  it('в обсуждении — «Завершить раунд» и пояснение, что голосования нет', () => {
    const s = playTurns(act(newGame(4, { quietRounds: 1 }), HOST, { type: 'next' }))
    render(<GameScreen />)
    show(s, { kind: 'player', id: 'p1' }, { memberId: 'p1', isHost: true })
    expect(screen.getByText('Обсуждаем открытое. В этом раунде голосования нет.')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Завершить раунд' }))
    expect(lastAction()).toEqual({ type: 'next' })
  })
})

describe('вид «Классика»', () => {
  afterEach(() => useLook.getState().setLook('shelter'))
  it('порядок: ход и управление над столом, стол, карты действий, редкое (журнал, участники, завершить) — внизу', () => {
    useLook.getState().setLook('classic')
    useTestPack(actionPack())
    pack = actionPack()
    const s = act(newGame(4, { actionCards: { enabled: true, perPlayer: 2 } }, 1, pack), HOST, { type: 'next' })
    const { container } = render(<GameScreen />)
    show(s, { kind: 'player', id: 'p1' }, { memberId: 'p1', isHost: true })
    const order = ['.phase', '.classic-table', '.actions', '.my-cards', '.log', '.game-service'].map((sel) => {
      const el = container.querySelector(sel)
      expect([sel, !!el]).toEqual([sel, true])
      return el!
    })
    const before = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)
    expect(before(order[0]!, order[1]!)).toBe(true)
    expect(before(order[1]!, order[2]!)).toBe(true)
    expect(before(order[1]!, order[3]!)).toBe(true)
    expect(before(order[2]!, order[4]!)).toBe(true)
    expect(before(order[3]!, order[4]!)).toBe(true)
    expect(order[5]!.contains(order[4]!)).toBe(true)
    expect(within(order[5] as HTMLElement).getByRole('button', { name: 'Завершить партию' })).toBeTruthy()
    pack = gamePack()
    useTestPack(pack)
  })
  it('стол — таблица: строки игроков, столбцы категорий; скрытые карты скрыты', () => {
    useLook.getState().setLook('classic')
    expect(document.documentElement.dataset['look']).toBe('classic')
    let s = act(newGame(4), HOST, { type: 'next' })
    const me = speaker(s)
    s = act(s, P(me), { type: 'reveal', slot: 1 })
    render(<GameScreen />)
    const other = s.players.find((p) => p.id !== me)!.id
    show(s, { kind: 'player', id: other }, { memberId: other })
    const table = screen.getByRole('table')
    const heads = within(table).getAllByRole('columnheader').map((h) => h.textContent)
    expect(heads).toEqual(['Игрок', ...pack.categories.map((c) => c.name.ru)])
    expect(within(table).getAllByRole('row')).toHaveLength(1 + s.players.length)
    const myRow = within(table).getAllByRole('row').find((r) => r.textContent!.includes(s.players.find((p) => p.id === me)!.name))!
    const cells = within(myRow).getAllByRole('cell')
    const profCard = s.players.find((p) => p.id === me)!.hand[1]!
    const text = pack.categories.find((c) => c.id === profCard.category)!.cards.find((c) => c.id === profCard.card)!.text.ru!
    expect(cells[2]!.textContent).toContain(text)
    expect(cells[1]!.textContent).toContain('скрыто')
  })
})
