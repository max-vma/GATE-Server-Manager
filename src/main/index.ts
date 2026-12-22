import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  app,
  type BrowserWindow,
  dialog,
  Menu,
  nativeImage,
  Notification,
  safeStorage,
  Tray,
} from 'electron'
import log from 'electron-log/main'

import type { Events } from '../shared/contracts'
import { Application } from './application'
import { registerIpc } from './ipc'
import { confirmServerStop } from './ipc/server-stop'
import {
  configureSession,
  isTrustedUrl,
  registerGateProtocol,
  registerGateScheme,
} from './security'
import { errorMessage } from './utils/errors'
import {
  APP_ICON,
  APP_TITLE,
  APP_USER_MODEL_ID,
  createMainWindow,
  restrictWindowNavigation,
} from './window'

registerGateScheme()

const dirname = path.dirname(fileURLToPath(import.meta.url))
const resources = app.isPackaged
  ? path.join(process.resourcesPath, 'resources')
  : path.join(app.getAppPath(), 'resources')
const testUserData = process.env.GATE_TEST_USER_DATA
const rendererUrl = process.env.ELECTRON_RENDERER_URL
const devUrl = !app.isPackaged && rendererUrl ? rendererUrl : undefined

if (!app.isPackaged && testUserData) app.setPath('userData', path.resolve(testUserData))

let window: BrowserWindow | undefined
let tray: Tray | undefined
let core: Application | undefined
let quitting = false
let prompting = false

function show(route?: string): void {
  if (!window) return
  window.show()
  if (window.isMinimized()) window.restore()
  window.focus()
  if (route) window.webContents.send('gate:event:navigate', route)
}

function run(action: () => Promise<unknown>): void {
  void action().catch((error: unknown) => {
    core?.logs.add(errorMessage(error, String(error)), 'app', 'ERROR')
    void dialog.showMessageBox({ type: 'error', message: errorMessage(error, 'Ошибка операции') })
  })
}

function updateTray(): void {
  if (!tray || !core) return
  const current = core
  const menu = Menu.buildFromTemplate([
    { label: 'Открыть GATE Server Manager', click: () => show() },
    { label: `Состояние: ${current.server.state.status}`, enabled: false },
    { type: 'separator' },
    {
      label: 'Запустить сервер',
      enabled: !current.server.active && !current.lock.busy,
      click: () => run(() => current.lock.run('Запуск', () => current.start())),
    },
    {
      label: 'Остановить сервер',
      enabled: current.server.active && !current.lock.busy,
      click: () =>
        run(() => current.lock.run('Остановка', () => confirmServerStop(current.server))),
    },
    {
      label: 'Перезапустить сервер',
      enabled: false,
      click: () => run(() => current.lock.run('Перезапуск', () => current.server.restart())),
    },
    { label: 'Открыть консоль', click: () => show('/console') },
    { type: 'separator' },
    { label: 'Выход', click: () => void requestQuit() },
  ])

  tray.setContextMenu(menu)
}

async function confirmLeaveActiveServer(current: Application): Promise<boolean> {
  const canLeave = Boolean(current.server.identity)
  const buttons = canLeave
    ? ['Отмена', 'Свернуть в трей', 'Оставить сервер и выйти']
    : ['Отмена', 'Свернуть в трей']
  const answer = await dialog.showMessageBox({
    type: 'question',
    title: 'Сервер работает',
    message: 'Остановка с гарантированным сохранением не подтверждена.',
    detail:
      'Сначала выполните Force World Save в игре (ESC → Player Management → Admin). В трее управление продолжит работать. При выходе сервер остаётся запущен, плановые копии, автоперезапуск и продление UPnP прекращаются; автоматический проброс портов истечёт. При следующем запуске приложение проверит идентичность процесса.',
    buttons,
    cancelId: 0,
    defaultId: 1,
  })

  if (answer.response === 1) {
    window?.hide()

    return false
  }

  return answer.response === 2 && canLeave
}

async function requestQuit(): Promise<void> {
  if (prompting) return
  prompting = true

  try {
    if (core?.lock.busy) {
      await dialog.showMessageBox({
        type: 'info',
        message: 'Дождитесь завершения текущей операции. Установку можно отменить на её странице.',
      })

      return
    }

    if (core?.server.active && !(await confirmLeaveActiveServer(core))) return
    quitting = true
    core?.dispose()
    tray?.destroy()
    setImmediate(() => app.quit())
  } finally {
    prompting = false
  }
}

function forwardEvent<K extends keyof Events>(event: K, payload: Events[K]): void {
  if (window && !window.isDestroyed()) window.webContents.send(`gate:event:${event}`, payload)
  if (event === 'status') updateTray()
}

function createCore(): Application {
  return new Application(
    app.getPath('userData'),
    resources,
    {
      isAvailable: () => safeStorage.isAsyncEncryptionAvailable(),
      encrypt: (value) => safeStorage.encryptStringAsync(value),
      decrypt: async (value) => (await safeStorage.decryptStringAsync(value)).result,
    },
    forwardEvent,
  )
}

function createTray(): Tray {
  const instance = new Tray(nativeImage.createFromPath(path.join(resources, APP_ICON)))

  instance.setToolTip(APP_TITLE)
  instance.on('double-click', () => show())

  return instance
}

function closeBehavior(target: BrowserWindow): void {
  target.on('close', (event) => {
    if (quitting) return
    event.preventDefault()
    if (core?.settings.data.settings.closeToTray) target.hide()
    else void requestQuit()
  })
}

function logRecoveredSettings(current: Application): void {
  if (!current.settings.recovered) return
  current.logs.add(
    'Настройки повреждены: оригинал сохранён, загружена резервная копия или безопасные значения по умолчанию.',
    'app',
    'WARNING',
  )

  if (current.settings.data.settings.notifications && Notification.isSupported()) {
    new Notification({
      title: APP_TITLE,
      body: 'Настройки восстановлены после повреждения. Проверьте конфигурацию.',
    }).show()
  }
}

function autoStart(current: Application): void {
  if (!current.settings.data.settings.startServerOnLaunch || current.server.active) return
  run(() => current.lock.run('Автозапуск', () => current.start()))
}

async function bootstrap(): Promise<void> {
  app.setAppUserModelId(APP_USER_MODEL_ID)
  log.initialize()
  log.transports.file.resolvePathFn = () => path.join(app.getPath('userData'), 'logs', 'main.log')
  configureSession(devUrl)
  registerGateProtocol()
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  const current = createCore()

  core = current
  await current.initialize()
  log.transports.file.level = current.settings.data.settings.logLevel
  const mainWindow = createMainWindow(resources, path.join(dirname, '../preload/index.cjs'))

  window = mainWindow
  restrictWindowNavigation(mainWindow)
  closeBehavior(mainWindow)
  registerIpc(
    current,
    () => window,
    (url) => isTrustedUrl(url, devUrl),
  )
  tray = createTray()
  updateTray()
  mainWindow.once('ready-to-show', () => show())
  await mainWindow.loadURL(devUrl ?? 'gate://app/index.html')
  logRecoveredSettings(current)
  autoStart(current)
}

function registerAppEvents(): void {
  app.on('second-instance', () => show())
  app.on('activate', () => show())
  app.on('before-quit', (event) => {
    if (quitting) return
    event.preventDefault()
    void requestQuit()
  })
  app.on('window-all-closed', () => {
    /* Tray owns application lifetime. */
  })
}

function handleStartupError(error: unknown): void {
  log.error(error)
  dialog.showErrorBox('GATE: ошибка запуска', errorMessage(error, String(error)))
  quitting = true
  app.quit()
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  registerAppEvents()
  void app.whenReady().then(bootstrap).catch(handleStartupError)
}
