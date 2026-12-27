import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { app, type BrowserWindow, dialog, Menu, nativeImage, Notification, Tray } from 'electron'

import type { Events } from '../shared/contracts'
import type { Application } from './application'
import { createDesktopApplication } from './bootstrap/application'
import { registerIpc } from './ipc'
import type { ApplicationRuntime } from './runtime'
import {
  configureSession,
  isTrustedUrl,
  registerGateProtocol,
  registerGateScheme,
} from './security'
import { errorMessage, redact } from './utils/errors'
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
let runtime: ApplicationRuntime | undefined
let startingRuntime: Promise<ApplicationRuntime> | undefined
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
    if (quitting) return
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
      click: () => run(() => current.commands.execute('server.start', undefined)),
    },
    {
      label: 'Остановить сервер',
      enabled: current.server.active && !current.lock.busy,
      click: () => run(() => current.commands.execute('server.stop', undefined)),
    },
    {
      label: 'Перезапустить сервер',
      enabled: false,
      click: () => run(() => current.commands.execute('server.restart', undefined)),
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
    const currentRuntime = runtime ?? (await startingRuntime)

    await currentRuntime?.shutdown()
  } catch {
    dialog.showErrorBox(
      'GATE: завершение',
      'Не удалось завершить очистку ресурсов или сохранить журнал. Игра принудительно не останавливалась.',
    )
  } finally {
    prompting = false

    if (quitting) {
      tray?.destroy()
      setImmediate(() => app.quit())
    }
  }
}

function forwardEvent<K extends keyof Events>(event: K, payload: Events[K]): void {
  if (window && !window.isDestroyed()) window.webContents.send(`gate:event:${event}`, payload)
  if (event === 'status') updateTray()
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
    if (core?.settings.preferences.closeToTray) target.hide()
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

  if (current.settings.preferences.notifications && Notification.isSupported()) {
    new Notification({
      title: APP_TITLE,
      body: 'Настройки восстановлены после повреждения. Проверьте конфигурацию.',
    }).show()
  }
}

function autoStart(current: Application): void {
  if (!current.settings.preferences.startServerOnLaunch || current.server.active) return
  run(() => current.commands.execute('server.start', undefined))
}

async function bootstrap(): Promise<void> {
  app.setAppUserModelId(APP_USER_MODEL_ID)
  configureSession(devUrl)
  registerGateProtocol()
  await fs.mkdir(app.getPath('userData'), { recursive: true })
  startingRuntime = createDesktopApplication(resources, forwardEvent)
  runtime = await startingRuntime

  if (quitting) {
    await runtime.shutdown()

    return
  }

  const current = runtime.application

  core = current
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

async function handleStartupError(error: unknown): Promise<void> {
  core?.logs.add(errorMessage(error), 'app', 'ERROR')

  try {
    await runtime?.shutdown()
  } catch {
    // Show the original startup failure; shutdown already attempted to drain resources.
  }

  dialog.showErrorBox('GATE: ошибка запуска', redact(errorMessage(error), core?.logs.secrets))
  quitting = true
  app.quit()
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  registerAppEvents()
  void app.whenReady().then(bootstrap).catch(handleStartupError)
}
