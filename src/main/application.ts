import { app, dialog, shell } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import type { AppInfo, DirectorySelection, InstallationInfo } from '../shared/types'
import { abiotic } from './games/abiotic-factor/adapter'
import { OperationLock } from './utils/lock'
import { invariant } from './utils/errors'
import { SettingsService } from './services/settings'
import { SteamCmdService } from './services/steamcmd'
import { ServerProcessService } from './services/server'
import { BackupService } from './services/backups'
import { WorldsService } from './services/worlds'
import { ConfigurationService } from './services/configuration'
import { MonitoringService } from './services/monitoring'
import { LogService } from './services/logging'
import { WindowsProcessDriver } from './services/process-driver'
import { diskFree, exists, rejectLinks, walk, writable } from './services/filesystem'
import { networkInfo } from './services/network'
import type { Events } from '../shared/contracts'
import type { SecretStorage } from './services/settings'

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
  private scheduler?: NodeJS.Timeout
  private nextBackup = Date.now()
  private sizeCache?: { directory: string; time: number; size: number }
  constructor(userData: string, resources: string, secure: SecretStorage, emit: <K extends keyof Events>(event: K, payload: Events[K]) => void) {
    this.settings = new SettingsService(userData, secure)
    this.logs = new LogService((lines) => emit('logs', lines))
    this.steam = new SteamCmdService(path.join(userData, 'steamcmd'), this.logs, (progress) => emit('progress', progress))
    this.server = new ServerProcessService(this.settings, new WindowsProcessDriver(path.join(resources, 'process.ps1')), this.logs, (status) => emit('status', status))
    this.backups = new BackupService(this.settings, app.getVersion(), this.server.requireStopped)
    this.worlds = new WorldsService(() => this.root, () => this.settings.data.config.world, this.server.requireStopped, () => this.backups.create('manual'))
    this.configuration = new ConfigurationService(() => this.root, () => this.settings.data.config.world, this.server.requireStopped)
    this.monitoring = new MonitoringService(this.server, this.settings, this.logs, (metrics) => emit('metrics', metrics))
    this.server.restartAction = () => this.lock.run('Автоперезапуск', () => this.start(true))
  }
  get root(): string { invariant(this.settings.data.directory, 'NO_DIRECTORY', 'Сначала выберите папку сервера.'); return this.settings.data.directory }
  async initialize(): Promise<void> {
    await this.settings.load()
    try { this.logs.secrets = [this.settings.getConfig().password] } catch { /* UI reports locked secret on access. */ }
    await this.server.initialize()
    this.monitoring.start()
    this.nextBackup = Date.now() + this.settings.data.settings.backupIntervalMinutes * 60000
    this.scheduler = setInterval(() => { void this.scheduledBackup() }, 30000)
  }
  async start(automatic = false): Promise<void> {
    this.server.requireStopped()
    const network = await networkInfo(this.settings.data.config)
    invariant(!network.conflicts.length, 'PORT_IN_USE', `UDP-порты заняты: ${network.conflicts.join(', ')}. Измените порты или остановите использующий их процесс.`)
    if (this.settings.data.settings.updateBeforeStart) await this.install('update')
    await this.server.start(automatic)
  }
  async install(mode: 'install' | 'update' | 'validate'): Promise<void> {
    await this.server.ensureStopped()
    const root = this.root
    if (await exists(abiotic.saved(root))) await this.backups.create('update')
    this.server.setState({ status: mode === 'install' ? 'installing' : 'updating', message: undefined })
    try {
      await this.steam.run(root, mode !== 'update')
      await this.settings.commit({ ...this.settings.data, updatedAt: new Date().toISOString() })
      this.sizeCache = undefined
      this.server.setState({ status: 'stopped', ready: false })
    } catch (error) { this.server.setState({ status: await exists(abiotic.executable(root)) ? 'stopped' : 'not_installed', ready: false }); throw error }
  }
  async selectDirectory(existing: boolean): Promise<DirectorySelection | null> {
    this.server.requireStopped()
    const response = await dialog.showOpenDialog({ title: existing ? 'Папка существующего сервера Abiotic Factor' : 'Папка установки сервера', properties: ['openDirectory', 'createDirectory'] })
    if (response.canceled) return null
    const directory = response.filePaths[0]
    this.checkDirectory(directory)
    await rejectLinks(directory); await writable(directory)
    const entries = (await fs.readdir(directory)).length
    const existingServer = await exists(abiotic.executable(directory))
    invariant(!existing || existingServer, 'EXE_MISSING', 'Выберите корневую папку установки, содержащую AbioticFactor/Binaries/Win64/AbioticFactorServer-Win64-Shipping.exe.')
    if (entries && !existingServer) {
      const choice = await dialog.showMessageBox({ type: 'warning', title: 'Папка не пуста', message: 'В папке есть другие файлы. SteamCMD может заменить файлы с совпадающими именами. Рекомендуется отдельная пустая папка.', buttons: ['Выбрать другую', 'Использовать эту папку'], defaultId: 0, cancelId: 0 })
      if (choice.response === 0) return null
    }
    const freeBytes = await diskFree(directory)
    invariant(freeBytes > 512 * 1024 ** 2, 'DISK_FULL', 'В выбранной папке недостаточно свободного места.')
    await this.settings.commit({ ...this.settings.data, directory })
    this.sizeCache = undefined; await this.server.initialize()
    return { directory, entries, existingServer, freeBytes }
  }
  checkDirectory(directory: string): void {
    const resolved = path.resolve(directory).toLowerCase()
    invariant(resolved !== path.parse(resolved).root.toLowerCase(), 'UNSAFE_DIRECTORY', 'Выберите отдельную папку, а не корень диска.')
    const protectedRoots = [app.getAppPath(), this.settings.root, process.env.SystemRoot, process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter((p): p is string => Boolean(p))
    for (const root of protectedRoots) {
      const protectedPath = path.resolve(root).toLowerCase()
      invariant(resolved !== protectedPath && !resolved.startsWith(protectedPath + path.sep) && !protectedPath.startsWith(resolved + path.sep), 'UNSAFE_DIRECTORY', 'Выберите папку вне системных каталогов и файлов приложения.')
    }
    const backup = path.resolve(this.settings.backupRoot).toLowerCase()
    invariant(resolved !== backup && !resolved.startsWith(backup + path.sep) && !backup.startsWith(resolved + path.sep), 'UNSAFE_DIRECTORY', 'Сервер и резервные копии должны храниться отдельно.')
  }
  async chooseBackups(): Promise<string | null> {
    const result = await dialog.showOpenDialog({ title: 'Директория резервных копий', properties: ['openDirectory', 'createDirectory'] })
    if (result.canceled) return null
    const folder = result.filePaths[0]
    await rejectLinks(folder); await writable(folder)
    invariant(path.resolve(folder) !== path.parse(path.resolve(folder)).root, 'UNSAFE_DIRECTORY', 'Выберите отдельную папку.')
    if (this.settings.data.directory) {
      const a = path.resolve(folder).toLowerCase(), b = path.resolve(this.root).toLowerCase()
      invariant(a !== b && !a.startsWith(b + path.sep) && !b.startsWith(a + path.sep), 'NESTED_BACKUPS', 'Директория резервных копий должна находиться вне сервера.')
    }
    await this.settings.commit({ ...this.settings.data, backupDirectory: folder })
    return folder
  }
  async installationInfo(): Promise<InstallationInfo> {
    const directory = this.settings.data.directory
    let freeBytes: number | null = null, sizeBytes: number | null = null, buildId: string | null = null
    const installed = !!directory && await exists(abiotic.executable(directory))
    if (directory && await exists(directory)) {
      freeBytes = await diskFree(directory)
      if (!this.sizeCache || this.sizeCache.directory !== directory || Date.now() - this.sizeCache.time > 300000) {
        const files = await walk(directory)
        this.sizeCache = { directory, time: Date.now(), size: files.reduce((sum, f) => sum + f.size, 0) }
      }
      sizeBytes = this.sizeCache.size
      for (const candidate of [path.join(directory, 'steamapps', 'appmanifest_2857200.acf'), path.join(this.steam.directory, 'steamapps', 'appmanifest_2857200.acf')]) {
        if (await exists(candidate)) { await rejectLinks(candidate); if ((await fs.stat(candidate)).size < 1024 ** 2) { const text = await fs.readFile(candidate, 'utf8'); buildId = text.match(/"buildid"\s+"(\d+)"/i)?.[1] ?? null; if (buildId) break } }
      }
    }
    return { directory, installed, steamcmd: await exists(path.join(this.steam.directory, 'steamcmd.exe')), freeBytes, sizeBytes, buildId, updatedAt: this.settings.data.updatedAt }
  }
  info(): AppInfo { return { version: app.getVersion(), userData: this.settings.root, backupDirectory: this.settings.backupRoot, secureStorage: this.settings.secure, secretLocked: this.settings.secretLocked, settingsRecovered: this.settings.recovered, platform: process.platform } }
  async openDirectory(directory: string): Promise<void> { await rejectLinks(directory); invariant(await exists(directory), 'DIRECTORY_MISSING', 'Папка не найдена.'); const error = await shell.openPath(directory); invariant(!error, 'OPEN_FAILED', 'Не удалось открыть папку в Проводнике.') }
  private async scheduledBackup(): Promise<void> {
    const prefs = this.settings.data.settings
    if (!prefs.backupEnabled || Date.now() < this.nextBackup || this.lock.busy) return
    this.nextBackup = Date.now() + prefs.backupIntervalMinutes * 60000
    if (this.server.active) { this.logs.add('Плановая копия пропущена: сервер работает. Согласованная копия требует остановки.', 'app', 'WARNING'); return }
    try { await this.lock.run('Плановое копирование', async () => { await this.server.ensureStopped(); return this.backups.create('scheduled') }); this.logs.add('Плановая резервная копия создана.', 'app', 'SYSTEM') }
    catch (error) { this.logs.add(`Резервная копия: ${error instanceof Error ? error.message : String(error)}`, 'app', 'ERROR') }
  }
  dispose(): void { if (this.scheduler) clearInterval(this.scheduler); this.monitoring.dispose(); this.server.dispose(); this.logs.dispose() }
}
