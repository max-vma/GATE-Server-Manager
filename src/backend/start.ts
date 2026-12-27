import path from 'node:path'

import { WindowsSecretStorage } from '../adapters/windows/secret-storage'
import { LogService } from '../main/logging'
import { RotatingFileSink } from '../main/logging/file-sink'
import { WindowsProcessDriver } from '../main/process-driver'
import { type ApplicationRuntime, startApplication } from '../main/runtime'
import { invariant } from '../main/utils/errors'
import type { BackendConfiguration } from './configuration'
import { headlessActions } from './headless-actions'
import { EventStream } from './http/events'
import { createHttpServer } from './http/server'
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
  const events = new EventStream()
  const logs = new LogService(
    (lines) => events.emit('logs', lines),
    new RotatingFileSink({ directory: path.join(config.dataDirectory, 'logs') }),
  )
  const protectedDirectories = [
    resources,
    config.dataDirectory,
    process.env.SystemRoot,
    process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'],
  ].filter((value): value is string => Boolean(value))

  const runtime = await startApplication({
    dataDirectory: config.dataDirectory,
    steamDirectory: path.join(config.dataDirectory, 'steamcmd'),
    version,
    protectedDirectories,
    processDriver: new WindowsProcessDriver(path.join(resources, 'process.ps1')),
    secrets: new WindowsSecretStorage(path.join(resources, 'secret-storage.ps1')),
    logger: logs,
    emit: (name, value) => events.emit(name, value),
    desktop: headlessActions,
    initializeSettings: (settings) =>
      initializeBackendSettings(settings, config, protectedDirectories),
  })
  const httpConfig = config.http ?? { host: '127.0.0.1', port: 3210, allowRemote: false }

  try {
    const http = await createHttpServer(runtime.application, httpConfig, events)

    try {
      await http.server.listen({ host: httpConfig.host, port: httpConfig.port })
    } catch (error) {
      await http.close()
      throw error
    }

    let shutdown: Promise<void> | undefined

    return {
      application: runtime.application,
      shutdown: () => {
        shutdown ??= Promise.all([http.close(), runtime.shutdown()]).then(() => {})

        return shutdown
      },
    }
  } catch (error) {
    await runtime.shutdown()
    throw error
  }
}
