import path from 'node:path'

import { LinuxProcessDriver } from '../adapters/linux/process-driver'
import { LinuxSecretStorage } from '../adapters/linux/secret-storage'
import { LinuxSteamCmdService } from '../adapters/linux/steamcmd'
import { WindowsSecretStorage } from '../adapters/windows/secret-storage'
import type { BackendPlatform } from '../main/platform'
import { type ProcessDriver, WindowsProcessDriver } from '../main/process-driver'
import type { SecretStorage } from '../main/settings'
import type { SteamInstallationFactory } from '../main/steamcmd/service'

export interface PlatformAdapters {
  processDriver: ProcessDriver
  secrets: SecretStorage
  steamFactory?: SteamInstallationFactory
}

export function createPlatformAdapters(
  platform: BackendPlatform,
  resources: string,
  dataDirectory: string,
): PlatformAdapters {
  if (platform === 'linux') {
    return {
      processDriver: new LinuxProcessDriver(),
      secrets: new LinuxSecretStorage(dataDirectory),
      steamFactory: (directory, logs, emit) => new LinuxSteamCmdService(directory, logs, emit),
    }
  }

  return {
    processDriver: new WindowsProcessDriver(path.join(resources, 'process.ps1')),
    secrets: new WindowsSecretStorage(path.join(resources, 'secret-storage.ps1')),
  }
}
