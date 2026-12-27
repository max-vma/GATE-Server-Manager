import path from 'node:path'

import { app, safeStorage } from 'electron'

import type { EventSink } from '../application-dependencies'
import { desktopActions } from '../ipc/desktop-actions'
import { protectedRoots } from '../ipc/directories'
import { LogService } from '../logging'
import { RotatingFileSink } from '../logging/file-sink'
import { WindowsProcessDriver } from '../process-driver'
import { type ApplicationRuntime, startApplication } from '../runtime'

export function createDesktopApplication(
  resources: string,
  emit: EventSink,
): Promise<ApplicationRuntime> {
  const dataDirectory = app.getPath('userData')
  const logger = new LogService(
    (lines) => emit('logs', lines),
    new RotatingFileSink({ directory: path.join(dataDirectory, 'logs') }),
  )

  return startApplication({
    dataDirectory,
    steamDirectory: path.join(dataDirectory, 'steamcmd'),
    version: app.getVersion(),
    protectedDirectories: protectedRoots(dataDirectory),
    processDriver: new WindowsProcessDriver(path.join(resources, 'process.ps1')),
    secrets: {
      id: 'electron-safe-storage',
      isAvailable: () => safeStorage.isAsyncEncryptionAvailable(),
      encrypt: (value) => safeStorage.encryptStringAsync(value),
      decrypt: async (value) => (await safeStorage.decryptStringAsync(value)).result,
    },
    logger,
    emit,
    desktop: desktopActions,
  })
}
