import fs from 'node:fs/promises'
import path from 'node:path'

import { app, shell } from 'electron'

import type { Events } from '../shared/contracts'
import type { AppInfo, DirectorySelection, InstallationInfo } from '../shared/types'
import { executable, saved } from './abiotic'
import { BackupService } from './backups'
import type { DesktopActions } from './commands/desktop-actions'
import { CommandExecutor } from './commands/executor'
import { createHandlers } from './commands/handlers'
import { ConfigurationService } from './configuration'
import { confirmNonEmptyDirectory, pickDirectory, protectedRoots } from './directories'
import { diskFree, exists, rejectLinks, writable } from './infra'
import { InstallationInspector } from './installation'
import { LogService } from './logging'
import { MonitoringService } from './monitoring'
import { networkInfo } from './network'
import { WindowsProcessDriver } from './process-driver'
import { ServerProcessService } from './server'
import type { SecretStorage } from './settings'
import { SettingsService } from './settings'
import { SteamCmdService } from './steamcmd'
import { errorMessage, invariant } from './utils/errors'
import { OperationLock } from './utils/lock'
import { isDriveRoot, pathsOverlap } from './utils/paths'
import { WorldsService } from './worlds'

const MIB = 1024 ** 2
const MIN_FREE_BYTES = 512 * MIB
const MINUTE_MS = 60_000
const BACKUP_CHECK_INTERVAL_MS = 30_000

export class Application {
  lock = new OperationLock()

  commands: CommandExecutor

  settings: SettingsService

  logs: LogService

  steam: SteamCmdService

  server: ServerProcessService

  backups: BackupService

  worlds: WorldsService

  configuration: ConfigurationService

  monitoring: MonitoringService

  private inspector: InstallationInspector

  private scheduler?: NodeJS.Timeout

  private nextBackup = Date.now()

  constructor(
    userData: string,
    resources: string,
    secure: SecretStorage,
    integrations: {
      emit: <K extends keyof Events>(event: K, payload: Events[K]) => void
      desktop: DesktopActions
    },
  ) {
    const { emit, desktop } = integrations

    this.settings = new SettingsService(userData, secure)
    this.logs = new LogService((lines) => emit('logs', lines))
    this.steam = new SteamCmdService(path.join(userData, 'steamcmd'), this.logs, (progress) =>
      emit('progress', progress),
    )
    this.inspector = new InstallationInspector(this.settings, this.steam.directory)
    this.server = new ServerProcessService(
      this.settings,
      new WindowsProcessDriver(path.join(resources, 'process.ps1')),
      this.logs,
      (status) => emit('status', status),
    )
    this.backups = new BackupService(this.settings, app.getVersion(), this.server.requireStopped)
    this.worlds = new WorldsService(
      () => this.root,
      () => this.settings.data.config.world,
      this.server.requireStopped,
      () => this.backups.create('manual'),
    )
    this.configuration = new ConfigurationService(
      () => this.root,
      () => this.settings.data.config.world,
      this.server.requireStopped,
    )
    this.monitoring = new MonitoringService(this.server, this.settings, this.logs, (metrics) =>
      emit('metrics', metrics),
    )
    this.commands = new CommandExecutor(createHandlers(this, desktop), {
      lock: this.lock,
      ensureStopped: () => this.server.ensureStopped(),
      logs: this.logs,
    })
    this.server.restartAction = () => this.commands.execute('server.autorestart', undefined)
  }

  get root(): string {
    invariant(this.settings.data.directory, 'NO_DIRECTORY', 'Server directory not selected.')

    return this.settings.data.directory
  }

  async initialize(): Promise<void> {
    await this.settings.load()

    try {
      this.logs.secrets = [this.settings.getConfig().password]
    } catch {
      /* UI reports locked secret on access. */
    }

    await this.server.initialize()
    this.monitoring.start()
    this.nextBackup = Date.now() + this.settings.data.settings.backupIntervalMinutes * MINUTE_MS
    this.scheduler = setInterval(() => {
      void this.scheduledBackup()
    }, BACKUP_CHECK_INTERVAL_MS)
  }

  async start(automatic = false): Promise<void> {
    this.server.requireStopped()
    const network = await networkInfo(this.settings.data.config)

    invariant(
      !network.conflicts.length,
      'PORT_IN_USE',
      `UDP ports in use: ${network.conflicts.join(', ')}. Change ports or stop the process using them.`,
    )
    if (this.settings.data.settings.updateBeforeStart) await this.install('update')
    await this.server.start(automatic)
  }

  async restart(): Promise<void> {
    if (this.server.active) await this.server.stop()
    else await this.start()
  }

  async install(mode: 'install' | 'update' | 'validate'): Promise<void> {
    await this.server.ensureStopped()
    const root = this.root
    let inspectionFailure: { error: unknown } | undefined

    if (await exists(saved(root))) await this.backups.create('update')

    try {
      await this.steam.run(root, mode !== 'update')
      await this.settings.commit({ ...this.settings.data, updatedAt: new Date().toISOString() })
    } finally {
      this.inspector.reset()

      try {
        await this.server.initialize()
      } catch (error) {
        this.server.setState({
          status: 'unknown',
          ready: false,
          message: 'Process inspection failed.',
        })
        this.logs.add(`Process inspection: ${errorMessage(error)}`, 'app', 'ERROR')
        inspectionFailure = { error }
      }
    }

    if (inspectionFailure) throw inspectionFailure.error
  }

  async selectDirectory(existing: boolean): Promise<DirectorySelection | null> {
    this.server.requireStopped()
    const directory = await pickDirectory(
      existing ? 'Existing Abiotic Factor server directory' : 'Server installation directory',
    )

    if (!directory) return null
    this.checkDirectory(directory)
    await rejectLinks(directory)
    await writable(directory)
    const entries = (await fs.readdir(directory)).length
    const existingServer = await exists(executable(directory))

    invariant(
      !existing || existingServer,
      'EXE_MISSING',
      'Select the root installation folder containing AbioticFactor/Binaries/Win64/AbioticFactorServer-Win64-Shipping.exe.',
    )
    if (entries && !existingServer && !(await confirmNonEmptyDirectory())) return null

    const freeBytes = await diskFree(directory)

    invariant(
      freeBytes > MIN_FREE_BYTES,
      'DISK_FULL',
      'Not enough free space in selected directory.',
    )
    await this.settings.commit({ ...this.settings.data, directory })
    this.inspector.reset()
    await this.server.initialize()

    return { directory, entries, existingServer, freeBytes }
  }

  checkDirectory(directory: string): void {
    invariant(!isDriveRoot(directory), 'UNSAFE_DIRECTORY', 'Select a folder, not a drive root.')

    for (const root of protectedRoots(this.settings.root)) {
      invariant(
        !pathsOverlap(directory, root),
        'UNSAFE_DIRECTORY',
        'Select a directory outside system folders and application files.',
      )
    }

    invariant(
      !pathsOverlap(directory, this.settings.backupRoot),
      'UNSAFE_DIRECTORY',
      'Server and backups must be stored separately.',
    )
  }

  async chooseBackups(): Promise<string | null> {
    const folder = await pickDirectory('Backup directory')

    if (!folder) return null
    await rejectLinks(folder)
    await writable(folder)
    invariant(!isDriveRoot(folder), 'UNSAFE_DIRECTORY', 'Select a folder.')

    if (this.settings.data.directory) {
      invariant(
        !pathsOverlap(folder, this.root),
        'NESTED_BACKUPS',
        'Backup directory must be outside server directory.',
      )
    }

    await this.settings.commit({ ...this.settings.data, backupDirectory: folder })

    return folder
  }

  async installationInfo(): Promise<InstallationInfo> {
    return this.inspector.inspect()
  }

  info(): AppInfo {
    return {
      version: app.getVersion(),
      userData: this.settings.root,
      backupDirectory: this.settings.backupRoot,
      secureStorage: this.settings.secure,
      secretLocked: this.settings.secretLocked,
      settingsRecovered: this.settings.recovered,
      platform: process.platform,
    }
  }

  async openDirectory(directory: string): Promise<void> {
    await rejectLinks(directory)
    invariant(await exists(directory), 'DIRECTORY_MISSING', 'Directory not found.')
    const error = await shell.openPath(directory)

    invariant(!error, 'OPEN_FAILED', 'Failed to open directory in Explorer.')
  }

  private async scheduledBackup(): Promise<void> {
    const prefs = this.settings.data.settings

    if (!prefs.backupEnabled || Date.now() < this.nextBackup || this.lock.busy) return
    this.nextBackup = Date.now() + prefs.backupIntervalMinutes * MINUTE_MS

    if (this.server.active) {
      this.logs.add(
        'Scheduled backup skipped: server is running. Consistent backup requires stopped server.',
        'app',
        'WARNING',
      )

      return
    }

    try {
      await this.commands.execute('backups.scheduled', undefined)
      this.logs.add('Scheduled backup created.', 'app', 'SYSTEM')
    } catch (error) {
      this.logs.add(`Backup: ${errorMessage(error, String(error))}`, 'app', 'ERROR')
    }
  }

  dispose(): void {
    if (this.scheduler) clearInterval(this.scheduler)
    this.monitoring.dispose()
    this.server.dispose()
    this.logs.dispose()
  }
}
