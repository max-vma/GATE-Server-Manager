import fs from 'node:fs/promises'
import path from 'node:path'

import { app, shell } from 'electron'

import type { Events } from '../shared/contracts'
import type { AppInfo, DirectorySelection, InstallationInfo } from '../shared/types'
import { confirmNonEmptyDirectory, pickDirectory, protectedRoots } from './directories'
import { abiotic } from './games/abiotic-factor/adapter'
import { InstallationInspector } from './installation'
import { BackupService } from './services/backups'
import { ConfigurationService } from './services/configuration'
import { diskFree, exists, rejectLinks, writable } from './services/filesystem'
import { LogService } from './services/logging'
import { MonitoringService } from './services/monitoring'
import { networkInfo } from './services/network'
import { WindowsProcessDriver } from './services/process-driver'
import { ServerProcessService } from './services/server'
import type { SecretStorage } from './services/settings'
import { SettingsService } from './services/settings'
import { SteamCmdService } from './services/steamcmd'
import { WorldsService } from './services/worlds'
import { errorMessage, invariant } from './utils/errors'
import { OperationLock } from './utils/lock'
import { isDriveRoot, pathsOverlap } from './utils/paths'

const MIB = 1024 ** 2
const MIN_FREE_BYTES = 512 * MIB
const MINUTE_MS = 60_000
const BACKUP_CHECK_INTERVAL_MS = 30_000

export class Application {
  lock = new OperationLock()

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
    emit: <K extends keyof Events>(event: K, payload: Events[K]) => void,
  ) {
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
    this.server.restartAction = () => this.lock.run('Автоперезапуск', () => this.start(true))
  }

  get root(): string {
    invariant(this.settings.data.directory, 'NO_DIRECTORY', 'Сначала выберите папку сервера.')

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
      `UDP-порты заняты: ${network.conflicts.join(', ')}. Измените порты или остановите использующий их процесс.`,
    )
    if (this.settings.data.settings.updateBeforeStart) await this.install('update')
    await this.server.start(automatic)
  }

  async install(mode: 'install' | 'update' | 'validate'): Promise<void> {
    await this.server.ensureStopped()
    const root = this.root

    if (await exists(abiotic.saved(root))) await this.backups.create('update')
    this.server.setState({
      status: mode === 'install' ? 'installing' : 'updating',
      message: undefined,
    })

    try {
      await this.steam.run(root, mode !== 'update')
      await this.settings.commit({ ...this.settings.data, updatedAt: new Date().toISOString() })
      this.inspector.reset()
      this.server.setState({ status: 'stopped', ready: false })
    } catch (error) {
      this.server.setState({
        status: (await exists(abiotic.executable(root))) ? 'stopped' : 'not_installed',
        ready: false,
      })
      throw error
    }
  }

  async selectDirectory(existing: boolean): Promise<DirectorySelection | null> {
    this.server.requireStopped()
    const directory = await pickDirectory(
      existing ? 'Папка существующего сервера Abiotic Factor' : 'Папка установки сервера',
    )

    if (!directory) return null
    this.checkDirectory(directory)
    await rejectLinks(directory)
    await writable(directory)
    const entries = (await fs.readdir(directory)).length
    const existingServer = await exists(abiotic.executable(directory))

    invariant(
      !existing || existingServer,
      'EXE_MISSING',
      'Выберите корневую папку установки, содержащую AbioticFactor/Binaries/Win64/AbioticFactorServer-Win64-Shipping.exe.',
    )
    if (entries && !existingServer && !(await confirmNonEmptyDirectory())) return null

    const freeBytes = await diskFree(directory)

    invariant(
      freeBytes > MIN_FREE_BYTES,
      'DISK_FULL',
      'В выбранной папке недостаточно свободного места.',
    )
    await this.settings.commit({ ...this.settings.data, directory })
    this.inspector.reset()
    await this.server.initialize()

    return { directory, entries, existingServer, freeBytes }
  }

  checkDirectory(directory: string): void {
    invariant(
      !isDriveRoot(directory),
      'UNSAFE_DIRECTORY',
      'Выберите отдельную папку, а не корень диска.',
    )

    for (const root of protectedRoots(this.settings.root)) {
      invariant(
        !pathsOverlap(directory, root),
        'UNSAFE_DIRECTORY',
        'Выберите папку вне системных каталогов и файлов приложения.',
      )
    }

    invariant(
      !pathsOverlap(directory, this.settings.backupRoot),
      'UNSAFE_DIRECTORY',
      'Сервер и резервные копии должны храниться отдельно.',
    )
  }

  async chooseBackups(): Promise<string | null> {
    const folder = await pickDirectory('Директория резервных копий')

    if (!folder) return null
    await rejectLinks(folder)
    await writable(folder)
    invariant(!isDriveRoot(folder), 'UNSAFE_DIRECTORY', 'Выберите отдельную папку.')

    if (this.settings.data.directory) {
      invariant(
        !pathsOverlap(folder, this.root),
        'NESTED_BACKUPS',
        'Директория резервных копий должна находиться вне сервера.',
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
    invariant(await exists(directory), 'DIRECTORY_MISSING', 'Папка не найдена.')
    const error = await shell.openPath(directory)

    invariant(!error, 'OPEN_FAILED', 'Не удалось открыть папку в Проводнике.')
  }

  private async scheduledBackup(): Promise<void> {
    const prefs = this.settings.data.settings

    if (!prefs.backupEnabled || Date.now() < this.nextBackup || this.lock.busy) return
    this.nextBackup = Date.now() + prefs.backupIntervalMinutes * MINUTE_MS

    if (this.server.active) {
      this.logs.add(
        'Плановая копия пропущена: сервер работает. Согласованная копия требует остановки.',
        'app',
        'WARNING',
      )

      return
    }

    try {
      await this.lock.run('Плановое копирование', async () => {
        await this.server.ensureStopped()

        return this.backups.create('scheduled')
      })
      this.logs.add('Плановая резервная копия создана.', 'app', 'SYSTEM')
    } catch (error) {
      this.logs.add(`Резервная копия: ${errorMessage(error, String(error))}`, 'app', 'ERROR')
    }
  }

  dispose(): void {
    if (this.scheduler) clearInterval(this.scheduler)
    this.monitoring.dispose()
    this.server.dispose()
    this.logs.dispose()
  }
}
