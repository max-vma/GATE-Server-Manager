import path from 'node:path'

import { BrowserWindow } from 'electron'

export const APP_USER_MODEL_ID = 'io.gate.servermanager'
export const APP_TITLE = 'GATE Server Manager'
export const APP_ICON = 'icon.png'

export function createMainWindow(resources: string, preload: string): BrowserWindow {
  return new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: '#101416',
    title: APP_TITLE,
    icon: path.join(resources, APP_ICON),
    autoHideMenuBar: true,
    webPreferences: {
      preload,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: false,
    },
  })
}

export function restrictWindowNavigation(target: BrowserWindow): void {
  target.webContents.on('will-navigate', (event) => event.preventDefault())
  target.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  target.webContents.on('will-attach-webview', (event) => event.preventDefault())
}
