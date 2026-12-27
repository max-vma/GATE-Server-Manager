import { app, shell } from 'electron'

import type { DesktopActions } from '../commands/desktop-actions'
import { invariant } from '../utils/errors'
import { confirm, openDialog, saveDialog } from './dialogs'
import { confirmNonEmptyDirectory, pickDirectory } from './directories'
import { confirmServerStop } from './server-stop'

export const desktopActions: DesktopActions = {
  pickDirectory,
  confirmNonEmptyDirectory,
  openDirectory: async (directory) => {
    const error = await shell.openPath(directory)

    invariant(!error, 'OPEN_FAILED', 'Failed to open directory in Explorer.')
  },
  confirm,
  openDialog,
  saveDialog,
  confirmServerStop,
  validateSettings: () => {},
  applySettings: (settings, previous) => {
    if (settings.launchAtLogin !== previous.launchAtLogin) {
      app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin })
    }
  },
}
