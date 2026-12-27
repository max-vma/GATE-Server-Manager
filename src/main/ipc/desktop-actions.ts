import { app } from 'electron'
import log from 'electron-log/main'

import type { DesktopActions } from '../commands/desktop-actions'
import { confirm, openDialog, saveDialog } from './dialogs'
import { confirmServerStop } from './server-stop'

export const desktopActions: DesktopActions = {
  confirm,
  openDialog,
  saveDialog,
  confirmServerStop,
  applySettings: (settings, previous) => {
    if (settings.launchAtLogin !== previous.launchAtLogin) {
      app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin })
    }

    log.transports.file.level = settings.logLevel
  },
}
