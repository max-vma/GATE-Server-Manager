import path from 'node:path'

import { WindowsSecretStorage } from '../adapters/windows/secret-storage'
import { LogService } from '../main/logging'
import { RotatingFileSink } from '../main/logging/file-sink'
import { WindowsProcessDriver } from '../main/process-driver'
import { startApplication } from '../main/runtime'
import { invariant } from '../main/utils/errors'
import type { BackendConfiguration } from './configuration'
import { headlessActions } from './headless-actions'
import { EventStream } from './http/events'
import { attachHttp, type BackendRuntime } from './http-runtime'
import { initializeBackendSettings } from './initialize-settings'
import { steamDirectory, validateManagerBase } from './managed-directories'

export async function startBackend(
  config: BackendConfiguration,
  resources: string,
  version: string,
): Promise<BackendRuntime> {
  invariant(
    process.platform === 'win32',
    'PLATFORM_UNSUPPORTED',
    'This backend currently supports Windows only.',
  )
  const events = new EventStream()
  const base = path.resolve(resources, '../../..')
  const systemDirectories = [
    process.env.SystemRoot,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
  ].filter((value): value is string => Boolean(value))

  validateManagerBase(base, systemDirectories)
  const logs = new LogService(
    (lines) => events.emit('logs', lines),
    new RotatingFileSink({ directory: path.join(config.dataDirectory, 'logs') }),
  )
  const protectedDirectories = [base, resources, config.dataDirectory, ...systemDirectories]

  const runtime = await startApplication({
    dataDirectory: config.dataDirectory,
    steamDirectory: await steamDirectory(base, config.dataDirectory),
    version,
    protectedDirectories,
    processDriver: new WindowsProcessDriver(path.join(resources, 'process.ps1')),
    secrets: new WindowsSecretStorage(path.join(resources, 'secret-storage.ps1')),
    logger: logs,
    emit: (name, value) => events.emit(name, value),
    desktop: headlessActions,
    initializeSettings: (settings) =>
      initializeBackendSettings(settings, config, protectedDirectories, base),
  })
  const httpConfig = config.http ?? { host: '127.0.0.1', port: 3210, allowRemote: false }

  return attachHttp(runtime, httpConfig, events, path.resolve(resources, '../../web'))
}
