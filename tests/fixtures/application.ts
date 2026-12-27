import type { DesktopActions } from '../../src/main/commands/desktop-actions'

export const silentDesktop: DesktopActions = {
  confirm: async () => false,
  openDialog: async () => null,
  saveDialog: async () => null,
  confirmServerStop: async () => {},
  applySettings: () => {},
}
