import { app, BrowserWindow, Menu, Tray, nativeImage, dialog, safeStorage, protocol, net, session, Notification } from 'electron'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import fs from 'node:fs/promises'
import log from 'electron-log/main'
import { Application } from './application'
import { registerIpc } from './ipc'
import { inside } from './services/filesystem'
import type { Events } from '../shared/contracts'

protocol.registerSchemesAsPrivileged([{ scheme: 'gate', privileges: { standard: true, secure: true, supportFetchAPI: true } }])
const dirname = path.dirname(fileURLToPath(import.meta.url))
const resources = app.isPackaged ? path.join(process.resourcesPath, 'resources') : path.join(app.getAppPath(), 'resources')
if (!app.isPackaged && process.env.GATE_TEST_USER_DATA) app.setPath('userData', path.resolve(process.env.GATE_TEST_USER_DATA))
let window: BrowserWindow | undefined
let tray: Tray | undefined
let core: Application | undefined
let quitting = false, prompting = false
const devUrl = !app.isPackaged ? process.env.ELECTRON_RENDERER_URL || undefined : undefined
const trusted = (url: string): boolean => { try { const u = new URL(url); return devUrl ? u.origin === new URL(devUrl).origin : u.protocol === 'gate:' && u.host === 'app' && u.pathname === '/index.html' } catch { return false } }
function show(route?: string): void { if (!window) return; window.show(); if (window.isMinimized()) window.restore(); window.focus(); if (route) window.webContents.send('gate:event:navigate', route) }
function run(action: () => Promise<unknown>): void { void action().catch((error: unknown) => { core?.logs.add(error instanceof Error ? error.message : String(error), 'app', 'ERROR'); void dialog.showMessageBox({ type: 'error', message: error instanceof Error ? error.message : 'Ошибка операции' }) }) }
function updateTray(): void {
  if (!tray || !core) return
  const current = core
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Открыть GATE Server Manager', click: () => show() },
    { label: `Состояние: ${current.server.state.status}`, enabled: false }, { type: 'separator' },
    { label: 'Запустить сервер', enabled: !current.server.active && !current.lock.busy, click: () => run(() => current.lock.run('Запуск', () => current.start())) },
    { label: 'Остановить сервер', enabled: current.server.active, click: () => run(() => current.server.stop()) },
    { label: 'Перезапустить сервер', enabled: current.server.active, click: () => run(() => current.lock.run('Перезапуск', () => current.server.restart())) },
    { label: 'Открыть консоль', click: () => show('/console') }, { type: 'separator' },
    { label: 'Выход', click: () => { void requestQuit() } },
  ]))
}
async function requestQuit(): Promise<void> {
  if (prompting) return
  prompting = true
  try {
    if (core?.lock.busy) { await dialog.showMessageBox({ type: 'info', message: 'Дождитесь завершения текущей операции. Установку можно отменить на её странице.' }); return }
    if (core?.server.active) {
      const canLeave = Boolean(core.server.identity)
      const answer = await dialog.showMessageBox({ type: 'question', title: 'Сервер работает', message: 'Команда безопасной остановки с сохранением не подтверждена.', detail: 'В трее управление продолжит работать. При выходе сервер остаётся запущен, плановые копии и автоперезапуск прекращаются. При следующем запуске приложение проверит идентичность процесса.', buttons: canLeave ? ['Отмена', 'Свернуть в трей', 'Оставить сервер и выйти'] : ['Отмена', 'Свернуть в трей'], cancelId: 0, defaultId: 1 })
      if (answer.response === 1) { window?.hide(); return }
      if (answer.response !== 2 || !canLeave) return
    }
    quitting = true; core?.dispose(); tray?.destroy(); setImmediate(() => app.quit())
  } finally { prompting = false }
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => show())
  app.on('activate', () => show())
  app.on('before-quit', (event) => { if (!quitting) { event.preventDefault(); void requestQuit() } })
  app.on('window-all-closed', () => { /* Tray owns application lifetime. */ })
  void app.whenReady().then(async () => {
    app.setAppUserModelId('io.gate.servermanager')
    log.initialize()
    log.transports.file.resolvePathFn = () => path.join(app.getPath('userData'), 'logs', 'main.log')
    session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
    session.defaultSession.setPermissionCheckHandler(() => false)
    const csp = `default-src 'none'; script-src 'self'${devUrl ? " 'unsafe-inline'" : ''}; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'${devUrl ? ` ${new URL(devUrl).origin.replace('http:', 'ws:')}` : ''}; base-uri 'none'; form-action 'none'; frame-src 'none'; object-src 'none'`
    session.defaultSession.webRequest.onHeadersReceived((details, callback) => callback({ responseHeaders: { ...details.responseHeaders, 'Content-Security-Policy': [csp] } }))
    protocol.handle('gate', async (request) => {
      try {
        const url = new URL(request.url)
        if (url.host !== 'app' || request.method !== 'GET') return new Response('Forbidden', { status: 403 })
        const relative = decodeURIComponent(url.pathname).replace(/^\//, '') || 'index.html'
        const file = inside(path.join(dirname, '../renderer'), relative)
        return await net.fetch(pathToFileURL(file).toString())
      } catch { return new Response('Not found', { status: 404 }) }
    })
    await fs.mkdir(app.getPath('userData'), { recursive: true })
    const emit = <K extends keyof Events>(event: K, payload: Events[K]): void => {
      if (window && !window.isDestroyed()) window.webContents.send(`gate:event:${event}`, payload)
      if (event === 'status') updateTray()
    }
    core = new Application(app.getPath('userData'), resources, {
      isAvailable: () => safeStorage.isAsyncEncryptionAvailable(),
      encrypt: (value) => safeStorage.encryptStringAsync(value),
      decrypt: async (value) => (await safeStorage.decryptStringAsync(value)).result,
    }, emit)
    await core.initialize()
    log.transports.file.level = core.settings.data.settings.logLevel
    window = new BrowserWindow({ width: 1440, height: 900, minWidth: 1100, minHeight: 700, show: false, backgroundColor: '#101416', title: 'GATE Server Manager', icon: path.join(resources, 'icon.png'), autoHideMenuBar: true, webPreferences: { preload: path.join(dirname, '../preload/index.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: false } })
    window.webContents.on('will-navigate', (event) => event.preventDefault())
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    window.webContents.on('will-attach-webview', (event) => event.preventDefault())
    window.on('close', (event) => { if (!quitting) { event.preventDefault(); if (core?.settings.data.settings.closeToTray) window?.hide(); else void requestQuit() } })
    registerIpc(core, () => window, trusted)
    tray = new Tray(nativeImage.createFromPath(path.join(resources, 'icon.png')))
    tray.setToolTip('GATE Server Manager'); tray.on('double-click', () => show()); updateTray()
    window.once('ready-to-show', () => show())
    await window.loadURL(devUrl ?? 'gate://app/index.html')
    if (core.settings.recovered) core.logs.add('Настройки повреждены: оригинал сохранён, загружена резервная копия или безопасные значения по умолчанию.', 'app', 'WARNING')
    if (core.settings.data.settings.startServerOnLaunch && !core.server.active) {
      const instance = core
      run(() => instance.lock.run('Автозапуск', () => instance.start()))
    }
    if (core.settings.data.settings.notifications && core.settings.recovered && Notification.isSupported()) new Notification({ title: 'GATE Server Manager', body: 'Настройки восстановлены после повреждения. Проверьте конфигурацию.' }).show()
  }).catch((error: unknown) => { log.error(error); dialog.showErrorBox('GATE: ошибка запуска', error instanceof Error ? error.message : String(error)); quitting = true; app.quit() })
}
