import type { InstallationInfo, InstallProgress } from '../../shared/types'
import type { PublicConfig, WebOnlyOutputs } from '../../shared/web-contracts'
import type { Application } from '../application'
import type { CommandHandlers } from './contracts'
import type { DesktopActions } from './desktop-actions'
import { savePreferences } from './preferences'

export function publicConfig(core: Application): PublicConfig {
  const config = core.settings.data.config

  return {
    name: config.name,
    maxPlayers: config.maxPlayers,
    port: config.port,
    queryPort: config.queryPort,
    world: config.world,
    lanOnly: config.lanOnly,
    passwordSet: Boolean(core.settings.data.secret) || core.settings.data.passwordRequired,
    passwordLocked: core.settings.secretLocked,
  }
}

export function webHandlers(
  core: Application,
  desktop: DesktopActions,
): Pick<CommandHandlers, keyof WebOnlyOutputs> {
  return {
    'web.settings.save': (input) => {
      invariant(
        !input.revision || input.revision === settingsRevision(core),
        'EXTERNAL_CHANGE',
        'Preferences changed in another tab. Reload before saving.',
      )

      return savePreferences(core, desktop, input.settings)
    },
    'web.server.stop': () => core.server.stop(),
    'web.server.restart': () => core.restart(),
    'web.server.forceStop': () => core.server.forceStop(),
    'web.worlds.delete': ({ id }) => core.worlds.delete(id),
    'web.backups.restore': ({ id }) => core.backups.restore(id),
    'web.backups.delete': ({ id }) => core.backups.delete(id),
    'web.snapshot': async () => {
      const installation = await core.installationInfo()

      return publicSnapshot(core, installation)
    },
    'web.configuration.get': () => publicConfig(core),
    'web.configuration.apply': async (input) => {
      invariant(
        !input.revision || input.revision === configRevision(core),
        'EXTERNAL_CHANGE',
        'Configuration changed in another tab. Reload before saving.',
      )

      if (input.password.action === 'replace') {
        core.logs.secrets = [...new Set([...core.logs.secrets, input.password.value])]
      }

      await core.settings.applyPublicConfig(input)

      return publicConfig(core)
    },
    'web.configuration.save': async (config) => {
      // Keep the envelope verbatim, including when the secret is locked.
      await core.settings.commit({ ...core.settings.data, config: { ...config, password: '' } })

      return publicConfig(core)
    },
    'web.password.change': async (change) => {
      if (change.action === 'keep') {
        return publicConfig(core)
      }

      const password = change.action === 'replace' ? change.value : ''

      if (password) {
        core.logs.secrets = [...new Set([...core.logs.secrets, password])]
      }

      await core.settings.changePassword(password)

      return publicConfig(core)
    },
  }
}

// Synchronous projection: the HTTP host captures its event cursor in the same JS turn.
export function publicSnapshot(
  core: Application,
  installation: InstallationInfo,
): WebOnlyOutputs['web.snapshot'] {
  return {
    server: { ...core.server.state },
    config: publicConfig(core),
    settings: core.settings.preferences,
    installation,
    progress: publicProgress(core.steam.progress),
    app: {
      ...core.info(),
      passwordSet: publicConfig(core).passwordSet,
      configurationRevision: configRevision(core),
      settingsRevision: settingsRevision(core),
      capabilities: { desktop: false, fileTransfers: true, localDirectories: true },
    },
    logs: core.logs.lines.slice(),
    metrics: core.monitoring.history.slice(),
  }
}

function configRevision(core: Application): string {
  return createHash('sha256')
    .update(
      JSON.stringify([
        core.settings.data.config,
        core.settings.data.secret,
        core.settings.data.passwordRequired,
      ]),
    )
    .digest('hex')
}

function settingsRevision(core: Application): string {
  return createHash('sha256').update(JSON.stringify(core.settings.preferences)).digest('hex')
}

export function publicProgress(progress: InstallProgress): InstallProgress {
  return {
    ...progress,
    error: progress.error ? 'Operation failed. Check backend logs.' : undefined,
  }
}

import { createHash } from 'node:crypto'

import { invariant } from '../utils/errors'
