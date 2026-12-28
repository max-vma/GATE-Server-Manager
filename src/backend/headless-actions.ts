import type { DesktopActions } from '../main/commands/desktop-actions'
import { AppError } from '../main/utils/errors'

function unavailable(): Promise<never> {
  return Promise.reject(
    new AppError(
      'DESKTOP_UNAVAILABLE',
      'This action requires the desktop host; browser operations are not implemented yet.',
    ),
  )
}

export const headlessActions: DesktopActions = {
  confirm: unavailable,
  pickDirectory: unavailable,
  confirmNonEmptyDirectory: unavailable,
  openDirectory: unavailable,
  openDialog: unavailable,
  saveDialog: unavailable,
  confirmServerStop: (server) => {
    return server.active ? unavailable() : Promise.resolve()
  },
  applySettings: () => {},
  validateSettings: (settings, previous) => {
    if (settings.launchAtLogin !== previous.launchAtLogin) {
      throw new AppError('DESKTOP_UNAVAILABLE', 'Desktop login integration is unavailable.')
    }
  },
}
