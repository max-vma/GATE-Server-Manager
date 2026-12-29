import type { Events } from '../shared/contracts'
import type { DesktopActions } from './commands/desktop-actions'
import type { LogService } from './logging'
import type { ProcessDriver } from './process-driver'
import type { SecretStorage, SettingsService } from './settings'
import type { SteamInstallationFactory } from './steamcmd/service'

export type EventSink = <K extends keyof Events>(event: K, payload: Events[K]) => void

export interface ApplicationDependencies {
  dataDirectory: string
  steamDirectory: string
  version: string
  insecureRemoteHttp?: boolean
  protectedDirectories: string[]
  processDriver: ProcessDriver
  steamFactory?: SteamInstallationFactory
  secrets: SecretStorage
  logger: LogService
  emit: EventSink
  desktop: DesktopActions
  initializeSettings?: (settings: SettingsService) => Promise<void>
}
