import path from 'node:path'

import { WindowsSecretStorage } from '../adapters/windows/secret-storage'
import { LogService } from '../main/logging'
import { RotatingFileSink } from '../main/logging/file-sink'
import { WindowsProcessDriver } from '../main/process-driver'
import { type ApplicationRuntime, startApplication } from '../main/runtime'
import { invariant } from '../main/utils/errors'
import type { BackendConfiguration } from './configuration'
import { headlessActions } from './headless-actions'
import { initializeBackendSettings } from './initialize-settings'

export async function startBackend(
  config: BackendConfiguration,
  resources: string,
  version: string,
): Promise<ApplicationRuntime> {
  invariant(
    process.platform === 'win32',
    'PLATFORM_UNSUPPORTED',
    'This backend currently supports Windows only.',
  )
  const logs = new LogService(
    () => {},
    new RotatingFileSink({ directory: path.join(config.dataDirectory, 'logs') }),
  )
  const protectedDirectories = [
    resources,
    config.dataDirectory,
    process.env.SystemRoot,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
  ].filter((value): value is string => Boolean(value))

  return startApplication({
    dataDirectory: config.dataDirectory,
    steamDirectory: path.join(config.dataDirectory, 'steamcmd'),
    version,
    protectedDirectories,
    processDriver: new WindowsProcessDriver(path.join(resources, 'process.ps1')),
    secrets: new WindowsSecretStorage(path.join(resources, 'secret-storage.ps1')),
    logger: logs,
    emit: () => {},
    desktop: headlessActions,
    initializeSettings: (settings) =>
      initializeBackendSettings(settings, config, protectedDirectories),
  })
}
