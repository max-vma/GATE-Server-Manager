import type { InstallProgress } from '../../shared/types'
import type { LogService } from '../logging'

export interface SteamInstallationService {
  readonly directory: string
  progress: InstallProgress
  run(target: string, validate: boolean): Promise<void>
  cancel(): void
  close(): void
}

export type SteamInstallationFactory = (
  directory: string,
  logs: LogService,
  emit: (progress: InstallProgress) => void,
) => SteamInstallationService
