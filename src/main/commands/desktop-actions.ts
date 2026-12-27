import type { Settings } from '../../shared/schemas'
import type { ServerProcessService } from '../server'

// Implemented by the temporary Electron entry point, never by the command executor.
export interface DesktopActions {
  pickDirectory(title: string): Promise<string | null>
  confirmNonEmptyDirectory(): Promise<boolean>
  openDirectory(directory: string): Promise<void>
  confirm(message: string): Promise<boolean>
  openDialog(extension: 'ini' | 'zip'): Promise<string | null>
  saveDialog(name: string, extension: 'ini' | 'zip' | 'txt'): Promise<string | null>
  confirmServerStop(server: Pick<ServerProcessService, 'active' | 'forceStop'>): Promise<void>
  applySettings(settings: Settings, previous: Settings): void
  validateSettings(settings: Settings, previous: Settings): void
}
