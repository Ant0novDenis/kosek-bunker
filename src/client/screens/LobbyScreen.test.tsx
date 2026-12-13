// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { GameSettingsSchema } from '@core/game/settings'
import { PROTOCOL_VERSION, type LobbyView, type ServerMessage } from '@shared/protocol'
import { initI18n } from '../i18n'
import type { WebSocketLike } from '../net/connection'
import { createSessionStore } from '../net/session'
import { setSessionStore } from '../net/sessionStore'
import { lastNick } from '../storage/prefs'
import { LobbyScreen } from './LobbyScreen'
import { MembersPanel } from '../lobby/MembersPanel'
import { useProfile } from '../profile/profileStore'

class WS implements WebSocketLike {
  static last: WS
  readyState = 0
  sent: { type: string; [k: string]: unknown }[] = []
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
  close(code = 1000) {
    this.readyState = 3
    this.onclose?.({ code })
  }
}
const say = (m: ServerMessage) => act(() => WS.last.onmessage?.({ data: JSON.stringify(m) }))

const settings = GameSettingsSchema.parse({ packId: 'standard' })
const lobby = (over: Partial<LobbyView> = {}): LobbyView => ({
  name: 'Вечерний бункер',
  phase: 'lobby',
  members: [
    { id: 'h', name: 'Хост', role: 'player', isHost: true, connected: true },
    { id: 'a', name: 'Аня', role: 'player', isHost: false, connected: true },
    { id: 'b', name: 'Боря', role: 'spectator', isHost: false, connected: false },
  ],
  settings,
  packs: [{ id: 'standard', name: { ru: 'Стандартный' }, languages: ['ru'], categories: [{ id: 'bio', name: { ru: 'Биология' } }], cardCount: 319 }],
  canStart: { ok: false, code: 'notEnoughPlayers', params: { min: 4, have: 2 } },
  ...over,
})

beforeEach(async () => {
  await initI18n('ru')
  localStorage.clear()
  const store = createSessionStore({ storage: localStorage, createSocket: () => new WS() })
  setSessionStore(store)
  store.getState().connect('ws://h:1/ws')
  act(() => {
    WS.last.readyState = 1
    WS.last.onopen?.({})
  })
})
afterEach(cleanup)

const enter = (you: { memberId: string; isHost: boolean; role?: 'player' | 'spectator' | 'leader' }, l = lobby()) =>
  say({ type: 'state', lobby: l, you: { role: 'player', ...you }, serverNow: Date.now() })

describe('вход в лобби', () => {
  it('ник подставлен из последнего введённого; вход отправляет join и запоминает ник', () => {
    lastNick.set('Kosek')
    render(<LobbyScreen />)
    say({ type: 'state', lobby: lobby(), serverNow: Date.now() })
    const input = screen.getByLabelText('Ваш ник') as HTMLInputElement
    expect(input.value).toBe('Kosek')
    fireEvent.change(input, { target: { value: 'Новый' } })
    fireEvent.click(screen.getByLabelText('Смотреть'))
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }))
    expect(WS.last.sent.at(-1)).toEqual({ type: 'join', name: 'Новый', role: 'spectator' })
    expect(lastNick.get()).toBe('Новый')
  })

  it('ник занят — предлагает вариант одним нажатием', () => {
    render(<LobbyScreen />)
    say({ type: 'state', lobby: lobby(), serverNow: Date.now() })
    say({ type: 'error', code: 'nickTaken', params: { suggestion: 'Аня 2' }, request: 'join' })
    expect(screen.getByText(/Ник занят/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Аня 2' }))
    expect(WS.last.sent.at(-1)).toMatchObject({ type: 'join', name: 'Аня 2' })
  })

  it('во время партии — только зрителем', () => {
    render(<LobbyScreen />)
    say({ type: 'state', lobby: lobby({ phase: 'game' }), serverNow: Date.now() })
    expect(screen.getByText('Партия уже идёт — можно войти только зрителем.')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Ваш ник'), { target: { value: 'Поздний' } })
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }))
    expect(WS.last.sent.at(-1)).toMatchObject({ role: 'spectator' })
  })
})

describe('лобби', () => {
  it('хост видит управление участниками и может менять настройки', () => {
    render(<LobbyScreen />)
    enter({ memberId: 'h', isHost: true })
    expect(screen.getByText('Вечерний бункер')).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Исключить' })).toHaveLength(2)
    expect(screen.getByText('не в сети')).toBeTruthy()
    const voting = screen.getByLabelText('Голосование', { selector: 'select' }) as HTMLSelectElement
    expect(voting.disabled).toBe(false)
    fireEvent.change(voting, { target: { value: 'anonymous' } })
    expect(WS.last.sent.at(-1)).toEqual({ type: 'updateSettings', patch: { votingMode: 'anonymous' } })
    expect(screen.getByText('Нужно хотя бы 4 игрока (сейчас 2).')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Начать партию' }) as HTMLButtonElement).disabled).toBe(true)
  })

  it('таймеры выключаются и включаются одним переключателем', () => {
    render(<LobbyScreen />)
    enter({ memberId: 'h', isHost: true })
    fireEvent.click(screen.getByLabelText('Таймеры'))
    expect(WS.last.sent.at(-1)).toEqual({ type: 'updateSettings', patch: { timers: { speech: 0, discussion: 0, justification: 0, voting: 0 } } })
    const off = lobby({ settings: { ...settings, timers: { speech: 0, discussion: 0, justification: 0, voting: 0 } } })
    enter({ memberId: 'h', isHost: true }, off)
    expect(screen.queryByLabelText('Речь игрока')).toBeNull()
    fireEvent.click(screen.getByLabelText('Таймеры'))
    expect(WS.last.sent.at(-1)).toEqual({ type: 'updateSettings', patch: { timers: { speech: 60, discussion: 180, justification: 30, voting: 60 } } })
  })

  it('карты действий: «по N у каждого» — одно число', () => {
    render(<LobbyScreen />)
    enter({ memberId: 'h', isHost: true })
    expect(screen.getByText('у каждого')).toBeTruthy()
    expect(screen.queryByText(/по 2 у каждого/)).toBeNull()
  })

  it('игрок не видит управления, настройки только для чтения, кнопки старта нет', () => {
    render(<LobbyScreen />)
    enter({ memberId: 'a', isHost: false })
    expect(screen.queryByRole('button', { name: 'Исключить' })).toBeNull()
    expect(screen.getByText('Настройки меняют хост и ведущий.')).toBeTruthy()
    expect(screen.getByLabelText('Голосование', { selector: 'select' }).matches(':disabled')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Начать партию' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Я смотрю' }))
    expect(WS.last.sent.at(-1)).toEqual({ type: 'setRole', member: 'a', role: 'spectator' })
  })

  it('исключение спрашивает подтверждение', () => {
    render(<LobbyScreen />)
    enter({ memberId: 'h', isHost: true })
    fireEvent.click(screen.getAllByRole('button', { name: 'Исключить' })[0]!)
    expect(screen.getByText('Исключить «Аня»?')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Да' }))
    expect(WS.last.sent.at(-1)).toEqual({ type: 'kickMember', member: 'a' })
  })

  it('можно начать — кнопка активна и шлёт start', () => {
    render(<LobbyScreen />)
    enter({ memberId: 'h', isHost: true }, lobby({ canStart: { ok: true } }))
    fireEvent.click(screen.getByRole('button', { name: 'Начать партию' }))
    expect(WS.last.sent.at(-1)).toEqual({ type: 'start' })
  })

  it('ошибка хоста показывается текстом', () => {
    render(<LobbyScreen />)
    enter({ memberId: 'a', isHost: false })
    say({ type: 'error', code: 'forbidden', request: 'start' })
    expect(screen.getByRole('alert').textContent).toBe('Это действие вам недоступно.')
  })

  it('обрыв связи — баннер «Хост недоступен»', () => {
    render(<LobbyScreen />)
    enter({ memberId: 'a', isHost: false })
    act(() => WS.last.onclose?.({ code: 1006 }))
    expect(screen.getByText('Хост недоступен, переподключаюсь…')).toBeTruthy()
  })

  it('протокол сообщений: hello содержит версию', () => {
    render(<LobbyScreen />)
    expect(WS.last.sent[0]).toMatchObject({ type: 'hello', protocol: PROTOCOL_VERSION })
  })
})

describe('привязка к месту', () => {
  it('хост в партии привязывает нового зрителя к месту отключённого игрока', () => {
    render(<LobbyScreen />)
    const l = lobby({
      phase: 'game',
      members: [
        { id: 'h', name: 'Хост', role: 'player', isHost: true, connected: true },
        { id: 'a', name: 'Аня', role: 'player', isHost: false, connected: false },
        { id: 'n', name: 'Аня с планшета', role: 'spectator', isHost: false, connected: true },
      ],
    })
    cleanup()
    enter({ memberId: 'h', isHost: true }, l)
    render(<MembersPanel />)
    const select = screen.getByLabelText('Привязать к месту') as HTMLSelectElement
    expect([...select.options].map((o) => o.textContent)).toContain('Аня')
    fireEvent.change(select, { target: { value: 'a' } })
    expect(WS.last.sent.at(-1)).toEqual({ type: 'bindMember', member: 'n', target: 'a' })
  })
})

describe('аватар в лобби', () => {
  it('отправляется при входе и досылается, если в профиле другой', () => {
    useProfile.getState().set({ avatar: 'data:image/jpeg;base64,AAAA' })
    render(<LobbyScreen />)
    say({ type: 'welcome', protocol: PROTOCOL_VERSION, isHost: false, serverNow: 0 })
    say({ type: 'state', lobby: lobby(), serverNow: 0 })
    fireEvent.change(screen.getByLabelText('Ваш ник'), { target: { value: 'Аня' } })
    fireEvent.click(screen.getByRole('button', { name: 'Войти' }))
    expect(WS.last.sent.at(-1)).toMatchObject({ type: 'join', avatar: 'data:image/jpeg;base64,AAAA' })
    useProfile.getState().set({ avatar: 'data:image/jpeg;base64,CCCC' })
    say({ type: 'state', lobby: lobby(), you: { memberId: 'a', role: 'player', isHost: false }, serverNow: 0 })
    expect(WS.last.sent.at(-1)).toEqual({ type: 'updateProfile', avatar: 'data:image/jpeg;base64,CCCC' })
    useProfile.getState().reset()
  })

  it('аватары участников видны в списке', () => {
    const l = lobby()
    l.members[1]!.avatar = 'data:image/png;base64,ZZ'
    say({ type: 'state', lobby: l, you: { memberId: 'h', role: 'player', isHost: true }, serverNow: 0 })
    const { container } = render(<MembersPanel />)
    expect(container.querySelector('img.avatar')!.getAttribute('src')).toBe('data:image/png;base64,ZZ')
  })
})
