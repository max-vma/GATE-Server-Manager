import fs from 'node:fs/promises'
import path from 'node:path'
import type { ServerState } from '../../shared/types'
import { serverConfigSchema } from '../../shared/schemas'
import type { SettingsService } from './settings'
import type { LogService } from './logging'
import { type ProcessDriver, type ProcessIdentity, identitySchema } from './process-driver'
import { atomicWrite, exists } from './filesystem'
import { abiotic } from '../games/abiotic-factor/adapter'
import { AppError, invariant } from '../utils/errors'

export function sameProcess(a: ProcessIdentity, b: ProcessIdentity): boolean { return a.pid === b.pid && a.created === b.created && a.executable.toLowerCase() === b.executable.toLowerCase() }
export function restartDelay(attempt: number, max: number): number | null { return attempt >= max ? null : Math.min(120000, 5000 * 2 ** attempt) }
export class ServerProcessService {
  state: ServerState = { status: 'not_installed', ready: false, restartAttempt: 0 }
  identity?: ProcessIdentity
  private launchedAt = 0
  private launchedPid?: number
  private stopping = false
  private launching = false
  private record: string
  private restartTimer?: NodeJS.Timeout
  restartAction?: () => Promise<void>
  constructor(private settings: SettingsService, private driver: ProcessDriver, private logs: LogService, private emit: (state: ServerState) => void) { this.record = path.join(settings.root, 'process.json') }
  get active(): boolean { return ['starting', 'running', 'stopping', 'unknown'].includes(this.state.status) }
  requireStopped = (): void => { invariant(!this.active, 'SERVER_ACTIVE', 'Сначала остановите сервер. Изменение файлов работающего мира небезопасно.') }
  async ensureStopped(): Promise<void> {
    this.requireStopped()
    if (this.settings.data.directory && (await this.driver.inspect(abiotic.executable(this.root))).length) {
      this.setState({ status: 'unknown', ready: false, message: 'Обнаружен внешний процесс этой установки. Остановите его самостоятельно.' })
      throw new AppError('EXTERNAL_PROCESS', 'Обнаружен работающий процесс сервера. Операция с файлами отменена.')
    }
  }
  setState(state: Partial<ServerState>): void { this.state = { ...this.state, ...state }; this.emit(this.state) }
  private get root(): string { invariant(this.settings.data.directory, 'NO_DIRECTORY', 'Сначала выберите папку сервера.'); return this.settings.data.directory }
  async initialize(): Promise<void> {
    if (this.restartTimer) { clearTimeout(this.restartTimer); this.restartTimer = undefined }
    if (!this.settings.data.directory || !await exists(abiotic.executable(this.root))) { this.setState({ status: 'not_installed' }); return }
    if (await exists(this.record)) {
      try {
        const raw: unknown = JSON.parse(await fs.readFile(this.record, 'utf8'))
        const saved = identitySchema.parse(raw)
        const savedConfig = serverConfigSchema.safeParse(typeof raw === 'object' && raw && 'config' in raw ? raw.config : {})
        const found = (await this.driver.inspect(abiotic.executable(this.root))).find((p) => sameProcess(saved, p))
        if (found) { this.identity = found; this.logs.tail(path.join(abiotic.saved(this.root), 'Logs')); this.setState({ status: 'starting', pid: found.pid, startedAt: Date.parse(found.created), launchConfig: savedConfig.success ? savedConfig.data : undefined, message: 'Процесс восстановлен; ожидается ответ Query.' }); return }
      } catch (error) { this.logs.add(`Восстановление процесса: ${error instanceof Error ? error.message : String(error)}`, 'app', 'WARNING') }
    }
    const found = await this.driver.inspect(abiotic.executable(this.root))
    if (found.length) { this.setState({ status: 'unknown', ready: false, message: 'Обнаружен внешний процесс этой установки. Остановите его самостоятельно перед управлением.' }); return }
    this.setState({ status: 'stopped', ready: false, pid: undefined, startedAt: undefined, launchConfig: undefined })
  }
  async start(automatic = false): Promise<void> {
    this.requireStopped()
    invariant(await exists(abiotic.executable(this.root)), 'EXE_MISSING', 'Исполняемый файл отсутствует. Установите сервер или проверьте файлы.')
    const previous = this.state.status
    this.launching = true
    this.setState({ status: 'starting', ready: false, message: 'Проверка процесса', restartAttempt: automatic ? this.state.restartAttempt : 0 })
    try {
      invariant((await this.driver.inspect(abiotic.executable(this.root))).length === 0, 'ALREADY_RUNNING', 'Процесс этой установки уже запущен.')
      const config = this.settings.getConfig(true); this.logs.secrets = [...new Set([...this.logs.secrets, config.password])]
      this.launchedAt = Date.now(); this.stopping = false
      this.launchedPid = await this.driver.launch(this.root, config)
      this.logs.tail(path.join(abiotic.saved(this.root), 'Logs'))
      this.logs.add('Запущен процесс сервера. Ожидается подтверждение Query.', 'app', 'SYSTEM')
      const launchConfig = { name: config.name, world: config.world, port: config.port, queryPort: config.queryPort, maxPlayers: config.maxPlayers, lanOnly: config.lanOnly }
      this.setState({ pid: this.launchedPid, startedAt: this.launchedAt, launchConfig, message: 'Процесс запущен; готовность ещё не подтверждена.' })
    } catch (error) { this.setState({ status: previous === 'crashed' ? 'crashed' : 'error', pid: undefined, message: 'Запуск не удался. Проверьте журнал и системные зависимости.' }); throw error }
    finally { this.launching = false }
  }
  async inspect(): Promise<ProcessIdentity | undefined> {
    if (!this.settings.data.directory || !this.active || this.launching) return undefined
    const candidates = await this.driver.inspect(abiotic.executable(this.root))
    if (this.state.status === 'unknown' && !this.identity) { if (!candidates.length) this.setState({ status: 'stopped', message: undefined }); return undefined }
    let current = this.identity ? candidates.find((p) => sameProcess(this.identity!, p)) : candidates.find((p) => p.pid === this.launchedPid)
    if (!current && !this.identity && candidates.length === 1 && Date.parse(candidates[0].created) >= this.launchedAt - 2000) current = candidates[0]
    if (current) {
      if (!this.identity) { this.identity = current; await atomicWrite(this.record, JSON.stringify({ ...current, config: this.state.launchConfig })); this.setState({ pid: current.pid, startedAt: Date.parse(current.created) }) }
      return current
    }
    if (!this.identity && Date.now() - this.launchedAt < 15000) return undefined
    const manual = this.stopping
    this.identity = undefined; this.launchedPid = undefined
    await fs.rm(this.record, { force: true })
    this.setState({ status: manual ? 'stopped' : 'crashed', ready: false, pid: undefined, startedAt: undefined, message: manual ? undefined : 'Процесс завершился. Причина может быть указана в журнале сервера.' })
    this.logs.add(manual ? 'Сервер остановлен пользователем.' : 'Процесс сервера завершился.', 'app', manual ? 'SYSTEM' : 'ERROR')
    if (!manual) this.scheduleRestart()
    return undefined
  }
  markReady(ready: boolean): void {
    if (!this.identity || this.stopping) return
    this.setState({ status: ready ? 'running' : 'starting', ready, message: ready ? 'Steam Query отвечает. Игровое соединение не проверялось.' : 'Процесс существует, Query не отвечает.' })
  }
  async stop(): Promise<void> { throw new AppError('GRACEFUL_UNCONFIRMED', 'Команда остановки с гарантированным сохранением не подтверждена. Сохраните мир через администратора в игре. Принудительное завершение доступно отдельным действием.') }
  async restart(): Promise<void> { if (this.active) await this.stop(); else await this.start() }
  async forceStop(): Promise<void> {
    if (this.restartTimer) { clearTimeout(this.restartTimer); this.restartTimer = undefined }
    invariant(this.identity, 'IDENTITY_UNCONFIRMED', 'Идентичность процесса ещё не подтверждена. Повторите после получения статуса.')
    const current = (await this.driver.inspect(abiotic.executable(this.root))).find((p) => sameProcess(this.identity!, p))
    invariant(current, 'IDENTITY_CHANGED', 'Процесс изменился. Завершение отменено.')
    this.stopping = true; this.setState({ status: 'stopping' })
    try { await this.driver.terminate(current); await this.inspect() }
    catch (error) { this.stopping = false; this.setState({ status: 'unknown', message: 'Не удалось подтвердить завершение процесса.' }); throw error }
  }
  private scheduleRestart(): void {
    const prefs = this.settings.data.settings
    if (!prefs.autoRestart || !this.restartAction) return
    const delay = restartDelay(this.state.restartAttempt, prefs.restartAttempts)
    if (delay === null) { this.logs.add('Лимит автоматических перезапусков исчерпан.', 'app', 'WARNING'); return }
    this.setState({ restartAttempt: this.state.restartAttempt + 1 })
    this.logs.add(`Повторный запуск через ${delay / 1000} с. Попытка ${this.state.restartAttempt}.`, 'app', 'SYSTEM')
    this.restartTimer = setTimeout(() => {
      this.restartTimer = undefined
      if (!this.settings.data.settings.autoRestart || this.active) return
      void this.restartAction!().catch((error: unknown) => { this.logs.add(error instanceof Error ? error.message : String(error), 'app', 'ERROR'); this.scheduleRestart() })
    }, delay)
  }
  dispose(): void { if (this.restartTimer) clearTimeout(this.restartTimer) }
}
