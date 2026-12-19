import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, session, shell } from 'electron'
import electronUpdater from 'electron-updater'
import type { PackBundle } from '@core/pack/archive'
import { importPackXml } from '@core/pack/xml/importXml'
import { ClientErrorReportSchema } from '@shared/clientError'
import { IPC, type AppInfo, type OpenLogsResult } from '@shared/ipc'
import { createLogger } from '@shared/log/logger'
import { installProcessErrorHandlers } from './log/processHandlers'
import { createRotatingFileSink } from './log/rotatingFileSink'
import { DiscoveryList, startListener } from '../server/discovery'
import { registerHostIpc } from './host/hostIpc'
import { createHostService, type HostService } from './host/hostService'
import { createFirewall } from './firewall'
import { createPackStore } from './packs/packStore'
import { checkForUpdate } from './updates'
import { createUpdateInstaller } from './updateInstaller'
import { createPresetStore } from './presets'
import { createSaveStore } from './saves/saveStore'
import { registerSavesIpc } from './saves/savesIpc'
import { registerPacksIpc } from './packs/packsIpc'
import standardPackXml from '../../packs/standard/standard.xml?raw'

// ASCII-путь для данных приложения (логи, паки, сохранения), независимо от productName.
// KB_USER_DATA — отдельная папка для сквозных тестов, чтобы не трогать данные пользователя.
app.setPath('userData', process.env['KB_USER_DATA'] || join(app.getPath('appData'), 'kosek-bunker'))

const logsDir = join(app.getPath('userData'), 'logs')
const log = createLogger({
  sink: createRotatingFileSink({ dir: logsDir, maxBytes: 5 * 1024 * 1024, maxFiles: 5 }),
  module: 'main',
  minLevel: app.isPackaged ? 'info' : 'debug',
  context: () => ({ version: app.getVersion() }),
})
installProcessErrorHandlers(process, log)

function registerIpc() {
  const clientLog = log.child('client')
  ipcMain.on(IPC.reportError, (event, payload: unknown) => {
    const parsed = ClientErrorReportSchema.safeParse(payload)
    if (!parsed.success) {
      log.warn('некорректный отчёт об ошибке от окна', { issues: parsed.error.issues, payload })
      return
    }
    const { err, ...rest } = parsed.data
    clientLog.error(`ошибка в окне: ${parsed.data.message}`, { err, device: 'desktop', frame: event.senderFrame?.url, ...rest })
  })
  ipcMain.handle(IPC.openLogsFolder, async (): Promise<OpenLogsResult> => {
    const reason = await shell.openPath(logsDir)
    if (reason) {
      log.warn('не удалось открыть папку логов', { logsDir, reason })
      return { ok: false, reason }
    }
    return { ok: true }
  })
  ipcMain.handle(IPC.appInfo, (): AppInfo => ({ version: app.getVersion(), platform: process.platform, logsDir, portable: PORTABLE }))
  registerSystem()

  const store = createPackStore({ dir: join(app.getPath('userData'), 'packs'), builtIns: loadBuiltInPacks(), log })
  registerHosting(store)
  registerPacksIpc({
    handle: (channel, listener) => ipcMain.handle(channel, listener),
    store,
    log,
    pickFile: async () => {
      const r = await dialog.showOpenDialog({
        properties: ['openFile'],
        filters: [{ name: 'Kosek Bunker pack', extensions: ['xml', 'bunkerpack'] }],
      })
      return r.canceled ? undefined : r.filePaths[0]
    },
    pickSavePath: async (defaultName, format) => {
      const r = await dialog.showSaveDialog({
        defaultPath: defaultName,
        filters: [format === 'xml' ? { name: 'XML', extensions: ['xml'] } : { name: 'Kosek Bunker pack', extensions: ['bunkerpack'] }],
      })
      return r.canceled ? undefined : r.filePath
    },
    readFile: async (path) => new Uint8Array(await readFile(path)),
    writeFile: (path, data) => writeFile(path, data),
  })
}

const { autoUpdater } = electronUpdater
let hostService: HostService | undefined

/** Портативная сборка (electron-builder выставляет эту переменную при запуске portable-exe). */
const PORTABLE = !!process.env['PORTABLE_EXECUTABLE_DIR']

/** Брандмауэр, обновления, внешние ссылки. */
function registerSystem() {
  const firewall = createFirewall({ platform: process.platform })
  ipcMain.handle(IPC.firewallStatus, () => firewall.status())
  ipcMain.handle(IPC.firewallAllow, async () => {
    const r = await firewall.allow()
    log.info('правило брандмауэра', { result: r })
    return r
  })
  ipcMain.handle(IPC.updateCheck, async () => {
    const r = await checkForUpdate({ current: app.getVersion() })
    log.info('проверка обновлений', { result: r.status, ...(r.status === 'available' ? { latest: r.latest } : {}), ...(r.status === 'failed' ? { reason: r.reason } : {}) })
    return r
  })
  const installer = createUpdateInstaller({
    portable: PORTABLE || !app.isPackaged,
    gameRunning: () => {
      const g = hostService?.room()?.snapshot().game
      return !!g && g.phase !== 'ended'
    },
    updater: () => {
      autoUpdater.autoDownload = false
      autoUpdater.logger = null
      return autoUpdater
    },
  })
  ipcMain.handle(IPC.updateInstall, async () => {
    const r = await installer.install()
    if (!r.ok) log.warn('обновление не установлено', { result: r })
    return r
  })
  // Только страницы релизов на GitHub — окно не может открыть произвольный адрес.
  ipcMain.handle(IPC.openExternal, async (_e, url: unknown) => {
    if (typeof url !== 'string' || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases(\/|$)/.test(url)) return { ok: false }
    await shell.openExternal(url)
    return { ok: true }
  })
}

/** Лобби на этом компьютере, автопоиск чужих лобби, пресеты настроек. */
function registerHosting(store: ReturnType<typeof createPackStore>) {
  const saves = createSaveStore(join(app.getPath('userData'), 'saves'), log)
  hostService = createHostService({
    log,
    saves,
    // Веб-клиент для телефонов: собранный интерфейс (в режиме разработки нужен npm run build).
    staticDir: join(import.meta.dirname, '../renderer'),
    appVersion: app.getVersion(),
    packs: { list: () => store.list().packs, get: (id) => store.get(id) },
  })
  const found = new DiscoveryList()
  startListener({ onAnnouncement: (from, a) => found.update(from, a, Date.now()), log })
    .then(() => log.info('автопоиск лобби включён'))
    .catch((e) => log.warn('автопоиск недоступен (порт UDP занят?) — подключение по адресу работает', { err: e }))
  registerHostIpc({
    handle: (channel, listener) => ipcMain.handle(channel, listener),
    host: hostService,
    presets: createPresetStore(join(app.getPath('userData'), 'presets.json'), log),
    discovered: () => found.list(Date.now()),
    log,
  })
  registerSavesIpc({
    handle: (channel, listener) => ipcMain.handle(channel, listener),
    saves,
    host: hostService,
    log,
    pickOpenPath: async () => {
      const r = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: 'Kosek Bunker save', extensions: ['json'] }] })
      return r.canceled ? undefined : r.filePaths[0]
    },
    pickSavePath: async (name) => {
      const r = await dialog.showSaveDialog({ defaultPath: name, filters: [{ name: 'Kosek Bunker save', extensions: ['json'] }] })
      return r.canceled ? undefined : r.filePath
    },
    readText: (path) => readFile(path, 'utf8'),
    writeText: (path, text) => writeFile(path, text, 'utf8'),
  })
}

/** Встроенные паки. Если стандартный пак вдруг не читается — пишем в лог и работаем без него. */
function loadBuiltInPacks(): PackBundle[] {
  const r = importPackXml(standardPackXml)
  if (!r.pack) {
    log.error('встроенный стандартный пак не прошёл проверку', { issues: r.issues.slice(0, 20) })
    return []
  }
  return [{ pack: r.pack, images: new Map() }]
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 760,
    minWidth: 720,
    minHeight: 520,
    show: false,
    title: 'Kosek Бункер',
    icon: join(import.meta.dirname, '../renderer/icon-256.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(import.meta.dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  win.once('ready-to-show', () => win.show())
  // Окно не открывает новые окна и не уходит на сторонние страницы.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) {
      e.preventDefault()
      log.warn('заблокирован переход окна', { url })
    }
  })
  win.webContents.on('render-process-gone', (_e, details) => {
    log.error('процесс окна завершился аварийно', { reason: details.reason, exitCode: details.exitCode })
  })
  win.webContents.on('console-message', (event) => {
    if (event.level === 'error') log.child('console').warn(event.message, { source: `${event.sourceId}:${event.lineNumber}` })
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (!app.isPackaged && devUrl) void win.loadURL(devUrl)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
}

app.on('child-process-gone', (_e, details) => {
  log.error('дочерний процесс Electron завершился', { type: details.type, reason: details.reason, exitCode: details.exitCode })
})

app.whenReady().then(async () => {
  log.info('приложение запущено', { platform: process.platform, electron: process.versions.electron, logsDir })
  // Окно ходит только к хостам в локальной сети. Поиск системного прокси (WPAD/PAC, VPN-клиенты)
  // задерживал WebSocket к 127.0.0.1 больше чем на 5 секунд — отключаем прокси для окна.
  await session.defaultSession.setProxy({ mode: 'direct' }).catch((e) => log.warn('не удалось отключить прокси для окна', { err: e }))
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  void hostService?.stop()
})

app.on('window-all-closed', () => {
  log.info('все окна закрыты, выход')
  if (process.platform !== 'darwin') app.quit()
})
