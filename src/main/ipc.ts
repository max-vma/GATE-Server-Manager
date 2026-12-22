import { app, dialog, ipcMain, type BrowserWindow } from 'electron'
import fs from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import log from 'electron-log/main'
import { inputs, type Channel, type Input, type Outputs } from '../shared/contracts'
import { defaultServerConfig } from '../shared/schemas'
import type { Result } from '../shared/types'
import type { Application } from './application'
import { AppError, invariant, redact } from './utils/errors'
import { atomicWrite, exists } from './services/filesystem'
import { copyArchive } from './services/archives'
import { networkInfo } from './services/network'

async function saveDialog(defaultPath: string, extension: string): Promise<string | null> {
  const result = await dialog.showSaveDialog({ defaultPath, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] })
  return result.canceled ? null : result.filePath ?? null
}
async function openDialog(extension: string): Promise<string | null> {
  const result = await dialog.showOpenDialog({ properties: ['openFile'], filters: [{ name: extension.toUpperCase(), extensions: [extension] }] })
  return result.canceled ? null : result.filePaths[0]
}
async function confirm(message: string): Promise<boolean> { return (await dialog.showMessageBox({ type: 'warning', message, buttons: ['Отмена', 'Продолжить'], defaultId: 0, cancelId: 0 })).response === 1 }
export function registerIpc(core: Application, window: () => BrowserWindow | undefined, trusted: (url: string) => boolean): void {
  const handlers: { [K in Channel]: (input: Input<K>) => Promise<Outputs[K]> | Outputs[K] } = {
    'app.snapshot': async () => ({ server: core.server.state, config: core.settings.getConfig(), settings: core.settings.data.settings, installation: await core.installationInfo(), progress: core.steam.progress, app: core.info(), logs: core.logs.lines, metrics: core.monitoring.history }),
    'app.info': () => core.info(),
    'app.openLogs': async () => { const dir = path.join(core.settings.root, 'logs'); await fs.mkdir(dir, { recursive: true }); await core.openDirectory(dir) },
    'server.start': () => core.start(), 'server.stop': () => core.server.stop(), 'server.restart': () => core.server.restart(),
    'server.forceStop': async () => { if (await confirm('Принудительно завершить сервер? Несохранённый прогресс может быть потерян. Сначала сохраните мир через администратора в игре.')) await core.server.forceStop() },
    'server.getStatus': () => core.server.state,
    'installation.selectDirectory': () => core.selectDirectory(false), 'installation.detectExistingServer': () => core.selectDirectory(true),
    'installation.install': () => core.install('install'), 'installation.update': () => core.install('update'), 'installation.validate': () => core.install('validate'),
    'installation.cancel': () => core.steam.cancel(), 'installation.get': () => core.installationInfo(), 'installation.openDirectory': () => core.openDirectory(core.root),
    'configuration.get': () => core.settings.getConfig(),
    'configuration.save': async (config) => { const result = await core.settings.saveConfig(config); core.logs.secrets = [...new Set([...core.logs.secrets, config.password])]; return result },
    'configuration.reset': async () => core.settings.saveConfig(defaultServerConfig),
    'sandbox.get': () => core.configuration.getSandbox(), 'sandbox.save': (s) => core.configuration.saveSandbox(s),
    'sandbox.import': async () => { const file = await openDialog('ini'); if (!file) return null; invariant((await fs.stat(file)).size < 2 * 1024 ** 2, 'INI_TOO_LARGE', 'Файл INI превышает 2 МБ.'); return core.configuration.importSandbox(await fs.readFile(file, 'utf8')) },
    'sandbox.export': async () => { const file = await saveDialog('SandboxSettings.ini', 'ini'); if (file) await atomicWrite(file, (await core.configuration.getSandbox()).source) },
    'worlds.list': () => core.worlds.list(), 'worlds.import': async () => { const file = await openDialog('zip'); if (file) await core.worlds.import(file) },
    'worlds.export': async (id) => { const file = await saveDialog(`${id}.zip`, 'zip'); if (file) await core.worlds.export(id, file) },
    'worlds.copy': (id) => core.worlds.copy(id),
    'worlds.delete': async (id) => { if (await confirm(`Удалить мир «${id}»? Сначала будет создана резервная копия Saved.`)) await core.worlds.delete(id) },
    'worlds.open': (id) => core.openDirectory(core.worlds.resolve(id)),
    'backups.list': () => core.backups.list(), 'backups.create': () => core.backups.create('manual'),
    'backups.restore': async (id) => { if (await confirm('Восстановить Saved из резервной копии? Текущие данные будут предварительно скопированы. Сервер должен быть остановлен.')) await core.backups.restore(id) },
    'backups.delete': async (id) => { if (await confirm('Удалить эту резервную копию безвозвратно?')) await core.backups.delete(id) },
    'backups.export': async (id) => { const file = await saveDialog(`GATE-backup-${id}.zip`, 'zip'); if (file) { const source = core.backups.archive(id); invariant(await exists(source), 'BACKUP_MISSING', 'Архив не найден.'); invariant(path.resolve(source).toLowerCase() !== path.resolve(file).toLowerCase(), 'SAME_PATH', 'Выберите другое имя для экспорта.'); await copyArchive(source, file) } },
    'backups.selectDirectory': () => core.chooseBackups(),
    'monitoring.getMetrics': () => core.monitoring.history, 'players.get': () => core.monitoring.players,
    'players.getAdmins': () => core.configuration.getAdmins(), 'players.saveAdmins': (s) => core.configuration.saveAdmins(s.revision, s.moderators),
    'network.get': () => networkInfo({ ...core.settings.data.config, ...core.server.state.launchConfig }), 'settings.get': () => core.settings.data.settings,
    'settings.save': async (settings) => { const previous = core.settings.data.settings; if (settings.launchAtLogin !== previous.launchAtLogin) app.setLoginItemSettings({ openAtLogin: settings.launchAtLogin }); const result = await core.settings.saveSettings(settings); log.transports.file.level = settings.logLevel; return result },
    'logs.export': async () => { const file = await saveDialog(`gate-logs-${Date.now()}.txt`, 'txt'); if (file) await atomicWrite(file, core.logs.lines.map((line) => `${line.time} [${line.level}] ${line.text}`).join('\r\n')) },
  }
  const reads = new Set<Channel>(['app.snapshot', 'app.info', 'server.getStatus', 'installation.get', 'installation.cancel', 'configuration.get', 'sandbox.get', 'worlds.list', 'backups.list', 'monitoring.getMetrics', 'players.get', 'players.getAdmins', 'network.get', 'settings.get'])
  const stoppedOperations = new Set<Channel>(['sandbox.save', 'sandbox.import', 'players.saveAdmins', 'worlds.import', 'worlds.export', 'worlds.copy', 'worlds.delete', 'backups.create', 'backups.restore', 'installation.selectDirectory', 'installation.detectExistingServer'])
  function register<K extends Channel>(channel: K): void {
    ipcMain.handle(`gate:${channel}`, async (event, payload: unknown): Promise<Result<Outputs[K]>> => {
      try {
        const owner = window()
        invariant(owner && event.sender === owner.webContents && event.senderFrame === owner.webContents.mainFrame && trusted(event.senderFrame.url), 'IPC_FORBIDDEN', 'Источник запроса не разрешён.')
        const input = inputs[channel].parse(payload) as Input<K>
        const execute = async (): Promise<Outputs[K]> => { if (stoppedOperations.has(channel)) await core.server.ensureStopped(); return handlers[channel](input) }
        return { ok: true, data: reads.has(channel) ? await execute() : await core.lock.run(channel, execute) }
      } catch (error) {
        const code = error instanceof AppError ? error.code : error instanceof z.ZodError ? 'VALIDATION' : 'OPERATION_FAILED'
        const message = error instanceof AppError ? error.message : error instanceof z.ZodError ? 'Проверьте введённые значения.' : 'Не удалось выполнить операцию. Проверьте права доступа, свободное место и журнал.'
        const details = redact(error instanceof Error ? error.message : String(error), core.logs.secrets)
        core.logs.add(`${channel}: ${code}: ${details}`, 'app', 'ERROR')
        return { ok: false, error: { code, message, details } }
      }
    })
  }
  for (const channel of Object.keys(inputs) as Channel[]) register(channel)
}
