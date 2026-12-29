import type { AppInfo, DirectorySelection, InstallationInfo } from '../shared/types'
import { saved } from './abiotic'
import type { ApplicationDependencies } from './application-dependencies'
import { ApplicationDirectories } from './application-directories'
import { BackupService } from './backups'
import { CommandExecutor } from './commands/executor'
import { createHandlers } from './commands/handlers'
import { ConfigurationService } from './configuration'
import { exists } from './infra'
import { InstallationInspector } from './installation'
import { prepareInstallationTarget } from './installation-target'
import type { LogService } from './logging'
import { MonitoringService } from './monitoring'
import { networkInfo } from './network'
import { ServerProcessService } from './server'
import { SettingsService } from './settings'
import { SteamCmdService } from './steamcmd'
import type { SteamInstallationService } from './steamcmd/service'
import { errorMessage, invariant } from './utils/errors'
import { OperationLock } from './utils/lock'
import { WorldsService } from './worlds'

const MINUTE_MS = 60_000
const BACKUP_CHECK_INTERVAL_MS = 30_000

export class Application {
  lock = new OperationLock()

  commands: CommandExecutor

  settings: SettingsService

  logs: LogService

  steam: SteamInstallationService

  server: ServerProcessService

  backups: BackupService

  worlds: WorldsService

  configuration: ConfigurationService

  monitoring: MonitoringService

  private inspector: InstallationInspector

  private scheduler?: NodeJS.Timeout

  private nextBackup = Date.now()

  private directories: ApplicationDirectories

  private closing = false

  private shutdownTask?: Promise<void>

  constructor(private dependencies: ApplicationDependencies) {
    const { emit, desktop, dataDirectory, secrets, logger, processDriver, version } = dependencies

    this.settings = new SettingsService(dataDirectory, secrets)
    this.logs = logger
    const steamFactory = dependencies.steamFactory ?? ((directory, logs, send) =>
      new SteamCmdService(directory, logs, send))

    this.steam = steamFactory(dependencies.steamDirectory, this.logs, (progress) =>
      emit('progress', progress),
    )
    this.inspector = new InstallationInspector(this.settings, this.steam.directory)
    this.server = new ServerProcessService(this.settings, processDriver, this.logs, (status) =>
      emit('status', status),
    )
    this.backups = new BackupService(this.settings, version, this.server.requireStopped)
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
    this.directories = new ApplicationDirectories({
      settings: this.settings,
      server: this.server,
      desktop,
      protectedDirectories: dependencies.protectedDirectories,
      invalidate: () => this.inspector.reset(),
    })
  }

  get root(): string {
    invariant(this.settings.data.directory, 'NO_DIRECTORY', 'Server directory not selected.')

    return this.settings.data.directory
  }

  async initialize(): Promise<void> {
    if (this.dependencies.initializeSettings)
      await this.dependencies.initializeSettings(this.settings)
    else await this.settings.load()

    try {
      this.logs.secrets = [this.settings.getConfig().password]
    } catch {
      /* UI reports locked secret on access. */
    }

    await this.server.initialize()
    this.logs.setLevel(this.settings.preferences.logLevel)
    this.monitoring.start()
    this.nextBackup = Date.now() + this.settings.preferences.backupIntervalMinutes * MINUTE_MS
    this.scheduler = setInterval(() => {
      void this.scheduledBackup()
    }, BACKUP_CHECK_INTERVAL_MS)
  }

  async start(automatic = false): Promise<void> {
    this.assertOpen()
    this.server.requireStopped()
    const network = await networkInfo(this.settings.getConfig(true))

    invariant(
      !network.conflicts.length,
      'PORT_IN_USE',
      `UDP ports in use: ${network.conflicts.join(', ')}. Change ports or stop the process using them.`,
    )
    if (this.settings.preferences.updateBeforeStart) await this.install('update')
    this.assertOpen()
    await this.server.start(automatic)
  }

  async restart(): Promise<void> {
    if (this.server.active) await this.server.stop()
    else await this.start()
  }

  async install(mode: 'install' | 'update' | 'validate'): Promise<void> {
    this.assertOpen()
    await this.server.ensureStopped()
    const root = this.root
    let inspectionFailure: { error: unknown } | undefined

    if (await exists(saved(root))) await this.backups.create('update')

    try {
      this.assertOpen()
      await prepareInstallationTarget(root)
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
    return this.directories.select(existing)
  }

  checkDirectory(directory: string): void {
    this.directories.check(directory)
  }

  async chooseBackups(): Promise<string | null> {
    return this.directories.chooseBackups()
  }

  async installationInfo(): Promise<InstallationInfo> {
    return this.inspector.inspect()
  }

  info(): AppInfo {
    return {
      version: this.dependencies.version,
      userData: this.settings.root,
      backupDirectory: this.settings.backupRoot,
      secureStorage: this.settings.secure,
      secretLocked: this.settings.secretLocked,
      settingsRecovered: this.settings.recovered,
      insecureRemoteHttp: this.dependencies.insecureRemoteHttp,
      platform: process.platform,
    }
  }

  async openDirectory(directory: string): Promise<void> {
    await this.directories.open(directory)
  }

  private async scheduledBackup(): Promise<void> {
    const prefs = this.settings.preferences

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
    this.closing = true
    this.commands.close()
    this.steam.close()
    if (this.scheduler) clearInterval(this.scheduler)
    this.monitoring.dispose()
    this.server.dispose()
    this.logs.dispose()
  }

  shutdown(): Promise<void> {
    this.shutdownTask ??= this.drain()

    return this.shutdownTask
  }

  private async drain(): Promise<void> {
    this.closing = true
    this.commands.close()
    if (this.scheduler) clearInterval(this.scheduler)
    this.steam.close()
    this.server.dispose()
    await Promise.all([this.lock.waitForIdle(), this.monitoring.stop()])

    if (this.server.active) {
      try {
        await this.server.inspect()
      } catch (error) {
        this.logs.add(`Exit process inspection: ${errorMessage(error)}`, 'app', 'WARNING')
      }
    }

    if (this.server.active && !this.server.identity) {
      this.logs.add(
        'Process identity is unconfirmed; manager exit does not terminate or adopt this process.',
        'app',
        'WARNING',
      )
    }

    this.server.dispose()
    await this.logs.close()
  }

  private assertOpen(): void {
    invariant(!this.closing, 'BACKEND_STOPPING', 'Manager is shutting down.')
  }
}
