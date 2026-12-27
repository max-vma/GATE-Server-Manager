import type { DesktopActions } from '../../src/main/commands/desktop-actions'

export const silentDesktop: DesktopActions = {
  pickDirectory: async () => null,
  confirmNonEmptyDirectory: async () => false,
  openDirectory: async () => {},
  confirm: async () => false,
  openDialog: async () => null,
  saveDialog: async () => null,
  confirmServerStop: async () => {},
  applySettings: () => {},
  validateSettings: () => {},
}
