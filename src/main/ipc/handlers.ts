import fs from 'node:fs/promises'
import path from 'node:path'

import { app } from 'electron'
import log from 'electron-log/main'

import type { Channel, Input, Outputs } from '../../shared/contracts'
import { defaultServerConfig } from '../../shared/schemas'
import type { Application } from '../application'
import { copyArchive } from '../services/archives'
import { atomicWrite, exists } from '../services/filesystem'
import { networkInfo } from '../services/network'
import { invariant } from '../utils/errors'
import { confirm, openDialog, saveDialog } from './dialogs'

const MAX_INI_BYTES = 2 * 1024 ** 2

export type Handlers = {
  [K in Channel]: (input: Input<K>) => Promise<Outputs[K]> | Outputs[K]
}

type HandlerGroup<K extends Channel> = Pick<Handlers, K>

function appHandlers(
  core: Application,
): HandlerGroup<'app.snapshot' | 'app.info' | 'app.openLogs'> {
  return {
    'app.snapshot': async () => ({
      server: core.server.state,
      config: core.settings.getConfig(),
      settings: core.settings.data.settings,
      installation: await core.installationInfo(),
      progress: core.steam.progress,
      app: core.info(),
      logs: core.logs.lines,
      metrics: core.monitoring.history,
    }),
    'app.info': () => core.info(),
    'app.openLogs': async () => {
      const directory = path.join(core.settings.root, 'logs')

      await fs.mkdir(directory, { recursive: true })
      await core.openDirectory(directory)
    },
  }
}

function serverHandlers(
  core: Application,
): HandlerGroup<
  'server.start' | 'server.stop' | 'server.restart' | 'server.forceStop' | 'server.getStatus'
> {
  return {
    'server.start': () => core.start(),
    'server.stop': () => core.server.stop(),
    'server.restart': () => core.server.restart(),
    'server.forceStop': async () => {
      const message =
        'Принудительно завершить сервер? Несохранённый прогресс может быть потерян. Сначала сохраните мир через администратора в игре.'

      if (await confirm(message)) await core.server.forceStop()
    },
    'server.getStatus': () => core.server.state,
  }
}

function installationHandlers(
  core: Application,
): HandlerGroup<
  | 'installation.selectDirectory'
  | 'installation.detectExistingServer'
  | 'installation.install'
  | 'installation.update'
  | 'installation.validate'
  | 'installation.cancel'
  | 'installation.get'
  | 'installation.openDirectory'
> {
  return {
    'installation.selectDirectory': () => core.selectDirectory(false),
    'installation.detectExistingServer': () => core.selectDirectory(true),
    'installation.install': () => core.install('install'),
    'installation.update': () => core.install('update'),
    'installation.validate': () => core.install('validate'),
    'installation.cancel': () => core.steam.cancel(),
    'installation.get': () => core.installationInfo(),
    'installation.openDirectory': () => core.openDirectory(core.root),
  }
}

function configurationHandlers(
  core: Application,
): HandlerGroup<'configuration.get' | 'configuration.save' | 'configuration.reset'> {
  return {
    'configuration.get': () => core.settings.getConfig(),
    'configuration.save': async (config) => {
      const result = await core.settings.saveConfig(config)

      core.logs.secrets = [...new Set([...core.logs.secrets, config.password])]

      return result
    },
    'configuration.reset': () => core.settings.saveConfig(defaultServerConfig),
  }
}

function sandboxHandlers(
  core: Application,
): HandlerGroup<'sandbox.get' | 'sandbox.save' | 'sandbox.import' | 'sandbox.export'> {
  return {
    'sandbox.get': () => core.configuration.getSandbox(),
    'sandbox.save': (values) => core.configuration.saveSandbox(values),
    'sandbox.import': async () => {
      const file = await openDialog('ini')

      if (!file) return null
      invariant(
        (await fs.stat(file)).size < MAX_INI_BYTES,
        'INI_TOO_LARGE',
        'Файл INI превышает 2 МБ.',
      )

      return core.configuration.importSandbox(await fs.readFile(file, 'utf8'))
    },
    'sandbox.export': async () => {
      const file = await saveDialog('SandboxSettings.ini', 'ini')

      if (file) await atomicWrite(file, (await core.configuration.getSandbox()).source)
    },
  }
}

function worldsHandlers(
  core: Application,
): HandlerGroup<
  | 'worlds.list'
  | 'worlds.import'
  | 'worlds.export'
  | 'worlds.copy'
  | 'worlds.delete'
  | 'worlds.open'
> {
  return {
    'worlds.list': () => core.worlds.list(),
    'worlds.import': async () => {
      const file = await openDialog('zip')

      if (file) await core.worlds.import(file)
    },
    'worlds.export': async (id) => {
      const file = await saveDialog(`${id}.zip`, 'zip')

      if (file) await core.worlds.export(id, file)
    },
    'worlds.copy': (id) => core.worlds.copy(id),
    'worlds.delete': async (id) => {
      const message = `Удалить мир «${id}»? Сначала будет создана резервная копия Saved.`

      if (await confirm(message)) await core.worlds.delete(id)
    },
    'worlds.open': (id) => core.openDirectory(core.worlds.resolve(id)),
  }
}

function backupHandlers(
  core: Application,
): HandlerGroup<
  | 'backups.list'
  | 'backups.create'
  | 'backups.restore'
  | 'backups.delete'
  | 'backups.export'
  | 'backups.selectDirectory'
> {
  return {
    'backups.list': () => core.backups.list(),
    'backups.create': () => core.backups.create('manual'),
    'backups.restore': async (id) => {
      const message =
        'Восстановить Saved из резервной копии? Текущие данные будут предварительно скопированы. Сервер должен быть остановлен.'

      if (await confirm(message)) await core.backups.restore(id)
    },
    'backups.delete': async (id) => {
      if (await confirm('Удалить эту резервную копию безвозвратно?')) await core.backups.delete(id)
    },
    'backups.export': async (id) => {
      const file = await saveDialog(`GATE-backup-${id}.zip`, 'zip')

      if (!file) return
      const source = core.backups.archive(id)

      invariant(await exists(source), 'BACKUP_MISSING', 'Архив не найден.')
      invariant(
        path.resolve(source).toLowerCase() !== path.resolve(file).toLowerCase(),
        'SAME_PATH',
        'Выберите другое имя для экспорта.',
      )
      await copyArchive(source, file)
    },
    'backups.selectDirectory': () => core.chooseBackups(),
  }
}

function monitoringHandlers(
  core: Application,
): HandlerGroup<
  'monitoring.getMetrics' | 'players.get' | 'players.getAdmins' | 'players.saveAdmins'
> {
  return {
    'monitoring.getMetrics': () => core.monitoring.history,
    'players.get': () => core.monitoring.players,
    'players.getAdmins': () => core.configuration.getAdmins(),
    'players.saveAdmins': (input) =>
      core.configuration.saveAdmins(input.revision, input.moderators),
  }
}

function settingsHandlers(
  core: Application,
): HandlerGroup<'network.get' | 'settings.get' | 'settings.save' | 'logs.export'> {
  return {
    'network.get': () =>
      networkInfo({ ...core.settings.data.config, ...core.server.state.launchConfig }),
    'settings.get': () => core.settings.data.settings,
    'settings.save': async (settings) => {
      const previous = core.settings.data.settings

      if (settings.launchAtLogin !== previous.launchAtLogin) {
        app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin })
      }

      const result = await core.settings.saveSettings(settings)

      log.transports.file.level = settings.logLevel

      return result
    },
    'logs.export': async () => {
      const file = await saveDialog(`gate-logs-${Date.now()}.txt`, 'txt')

      if (file) {
        await atomicWrite(
          file,
          core.logs.lines.map((line) => `${line.time} [${line.level}] ${line.text}`).join('\r\n'),
        )
      }
    },
  }
}

export function createHandlers(core: Application): Handlers {
  return {
    ...appHandlers(core),
    ...serverHandlers(core),
    ...installationHandlers(core),
    ...configurationHandlers(core),
    ...sandboxHandlers(core),
    ...worldsHandlers(core),
    ...backupHandlers(core),
    ...monitoringHandlers(core),
    ...settingsHandlers(core),
  }
}
