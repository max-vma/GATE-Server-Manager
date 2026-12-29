import path from 'node:path'

import { LogService } from '../main/logging'
import { RotatingFileSink } from '../main/logging/file-sink'
import { resolveBackendPlatform } from '../main/platform'
import { startApplication } from '../main/runtime'
import type { BackendConfiguration } from './configuration'
import { headlessActions } from './headless-actions'
import { EventStream } from './http/events'
import { attachHttp, type BackendRuntime } from './http-runtime'
import { initializeBackendSettings } from './initialize-settings'
import { steamDirectory, validateManagerBase } from './managed-directories'
import { createPlatformAdapters } from './platform-adapters'

export async function startBackend(
  config: BackendConfiguration,
  resources: string,
  version: string,
): Promise<BackendRuntime> {
  const platform = resolveBackendPlatform(process.platform)
  const events = new EventStream()
  const base = path.resolve(resources, '../../..')
  const systemDirectories =
    platform === 'windows'
      ? [process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(
          (value): value is string => Boolean(value),
        )
      : []

  validateManagerBase(base, systemDirectories)
  const logs = new LogService(
    (lines) => events.emit('logs', lines),
    new RotatingFileSink({ directory: path.join(config.dataDirectory, 'logs') }),
  )
  const protectedDirectories = [base, resources, config.dataDirectory, ...systemDirectories]
  const httpConfig = config.http ?? { host: '127.0.0.1', port: 3210 }
  const installationPath =
    config.installDirectory ?? config.serverDirectory ?? path.join(base, 'server')
  const linuxSteamDirectory = path.join(path.dirname(installationPath), '.gate-steamcmd')
  const adapters = createPlatformAdapters(platform, resources, config.dataDirectory)

  const runtime = await startApplication({
    dataDirectory: config.dataDirectory,
    steamDirectory:
      platform === 'linux' ? linuxSteamDirectory : await steamDirectory(base, config.dataDirectory),
    version,
    insecureRemoteHttp: httpConfig.host === '0.0.0.0',
    protectedDirectories,
    processDriver: adapters.processDriver,
    secrets: adapters.secrets,
    steamFactory: adapters.steamFactory,
    logger: logs,
    emit: (name, value) => events.emit(name, value),
    desktop: headlessActions,
    initializeSettings: (settings) =>
      initializeBackendSettings(settings, config, protectedDirectories, base),
  })

  return attachHttp(runtime, httpConfig, events, path.resolve(resources, '../../web'))
}
