import fs from 'node:fs/promises'
import path from 'node:path'

import { isServerActive, type ServerState } from '../../shared/types'
import { executable, logs as logsPath } from '../abiotic'
import { atomicWrite, exists } from '../infra/filesystem'
import type { LogService } from '../logging'
import { UPnPService } from '../network/upnp'
import type { ProcessDriver, ProcessIdentity } from '../process-driver'
import type { SettingsService } from '../settings'
import { AppError, errorMessage, invariant } from '../utils/errors'
import {
  exitOutcome,
  GRACEFUL_UNCONFIRMED_MESSAGE,
  launchConfigOf,
  matchProcess,
  readyState,
  restartDelay,
  sameProcess,
  SPAWN_GRACE_MS,
  startFailureState,
  STOPPED_STATE,
} from './policy'
import { recoverProcess } from './recovery'

export class ServerProcessService {
  readonly upnpService = new UPnPService()

  state: ServerState = { status: 'not_installed', ready: false, restartAttempt: 0 }

  identity?: ProcessIdentity

  private launchedAt = 0

  private launchedPid?: number

  private stopping = false

  private launching = false

  private record: string

  private restartTimer?: ReturnType<typeof setTimeout>

  restartAction?: () => Promise<void>

  constructor(
    private settings: SettingsService,
    private driver: ProcessDriver,
    private logs: LogService,
    private emit: (state: ServerState) => void,
  ) {
    this.record = path.join(settings.root, 'process.json')
  }

  get active(): boolean {
    return isServerActive(this.state.status)
  }

  requireStopped = (): void => {
    invariant(
      !this.active,
      'SERVER_ACTIVE',
      'Stop the server first. Modifying files of a running world is unsafe.',
    )
  }

  async ensureStopped(): Promise<void> {
    this.requireStopped()

    if (this.settings.data.directory && (await this.driver.inspect(executable(this.root))).length) {
      this.setState({
        status: 'unknown',
        ready: false,
        message: 'External process of this installation detected. Stop it manually.',
      })
      throw new AppError(
        'EXTERNAL_PROCESS',
        'Running server process detected. File operation cancelled.',
      )
    }
  }

  setState(state: Partial<ServerState>): void {
    this.state = { ...this.state, ...state }
    this.emit(this.state)
  }

  private get root(): string {
    invariant(this.settings.data.directory, 'NO_DIRECTORY', 'Server directory not selected.')

    return this.settings.data.directory
  }

  async initialize(): Promise<void> {
    this.clearRestartTimer()
    const root = this.settings.data.directory

    if (!root || !(await exists(executable(root)))) {
      this.setState({ status: 'not_installed' })

      return
    }

    if (await exists(this.record)) {
      const recovered = await recoverProcess(this.record, root, this.driver, this.logs)

      if (recovered) {
        this.identity = recovered.identity
        this.setState({
          status: 'starting',
          pid: recovered.identity.pid,
          startedAt: Date.parse(recovered.identity.created),
          launchConfig: recovered.launchConfig,
          message: 'Process recovered; awaiting Query response.',
        })
        if (recovered.launchConfig) this.upnpService.start(recovered.launchConfig)

        return
      }
    }

    const found = await this.driver.inspect(executable(root))

    if (found.length) {
      this.setState({
        status: 'unknown',
        ready: false,
        message: 'External server process detected. Stop it manually before managing.',
      })

      return
    }

    this.setState(STOPPED_STATE)
  }

  async start(automatic = false): Promise<void> {
    this.requireStopped()
    invariant(
      await exists(executable(this.root)),
      'EXE_MISSING',
      'Executable not found. Install server or verify files.',
    )
    const previous = this.state.status

    this.launching = true
    this.setState({
      status: 'starting',
      ready: false,
      message: 'Process check',
      restartAttempt: automatic ? this.state.restartAttempt : 0,
    })

    try {
      invariant(
        (await this.driver.inspect(executable(this.root))).length === 0,
        'ALREADY_RUNNING',
        'Process of this installation already running.',
      )
      const config = this.settings.getConfig(true)

      this.logs.secrets = [...new Set([...this.logs.secrets, config.password])]
      this.launchedAt = Date.now()
      this.stopping = false
      this.launchedPid = await this.driver.launch(this.root, config)
      this.logs.tail(path.join(logsPath(this.root), 'Logs'))
      this.logs.add('Server process started. Awaiting Query confirmation.', 'app', 'SYSTEM')
      this.setState({
        pid: this.launchedPid,
        startedAt: this.launchedAt,
        launchConfig: launchConfigOf(config),
        message: 'Process started; readiness not yet confirmed.',
      })
      this.upnpService.start(config)
    } catch (error) {
      this.setState(startFailureState(previous))
      throw error
    } finally {
      this.launching = false
    }
  }

  async inspect(): Promise<ProcessIdentity | undefined> {
    if (!this.settings.data.directory || !this.active || this.launching) return undefined
    const candidates = await this.driver.inspect(executable(this.root))

    if (this.state.status === 'unknown' && !this.identity) {
      if (!candidates.length) this.setState({ status: 'stopped', message: undefined })

      return undefined
    }

    const current = matchProcess(this.identity, candidates, this.launchedPid, this.launchedAt)

    if (current) {
      await this.confirmIdentity(current)

      return current
    }

    if (!this.identity && Date.now() - this.launchedAt < SPAWN_GRACE_MS) return undefined
    await this.handleExit()

    return undefined
  }

  private async confirmIdentity(current: ProcessIdentity): Promise<void> {
    if (this.identity) return
    this.identity = current
    await atomicWrite(this.record, JSON.stringify({ ...current, config: this.state.launchConfig }))
    this.setState({ pid: current.pid, startedAt: Date.parse(current.created) })
  }

  private async handleExit(): Promise<void> {
    const manual = this.stopping
    const exit = exitOutcome(manual)

    this.identity = undefined
    this.launchedPid = undefined
    this.upnpService.stop()
    await fs.rm(this.record, { force: true })
    this.setState(exit.state)
    this.logs.add(exit.text, 'app', exit.level)
    if (!manual) this.scheduleRestart()
  }

  markReady(ready: boolean): void {
    if (!this.identity || this.stopping) return
    this.setState(readyState(ready))
  }

  stop(): Promise<void> {
    return Promise.reject(new AppError('GRACEFUL_UNCONFIRMED', GRACEFUL_UNCONFIRMED_MESSAGE))
  }

  async restart(): Promise<void> {
    if (this.active) await this.stop()
    else await this.start()
  }

  async forceStop(): Promise<void> {
    this.clearRestartTimer()
    invariant(
      this.identity,
      'IDENTITY_UNCONFIRMED',
      'Process identity not yet confirmed. Retry after status is received.',
    )
    const known = this.identity
    const current = (await this.driver.inspect(executable(this.root))).find((candidate) =>
      sameProcess(known, candidate),
    )

    invariant(current, 'IDENTITY_CHANGED', 'Process changed. Termination cancelled.')
    this.stopping = true
    this.setState({ status: 'stopping' })

    try {
      await this.driver.terminate(current)
      await this.inspect()
    } catch (error) {
      this.stopping = false
      this.setState({ status: 'unknown', message: 'Failed to confirm process termination.' })
      throw error
    }
  }

  private clearRestartTimer(): void {
    if (!this.restartTimer) return
    clearTimeout(this.restartTimer)
    this.restartTimer = undefined
  }

  private scheduleRestart(): void {
    const prefs = this.settings.data.settings
    const action = this.restartAction

    if (!prefs.autoRestart || !action) return
    const delay = restartDelay(this.state.restartAttempt, prefs.restartAttempts)

    if (delay === null) {
      this.logs.add('Automatic restart limit reached.', 'app', 'WARNING')

      return
    }

    this.setState({ restartAttempt: this.state.restartAttempt + 1 })
    this.logs.add(
      `Restarting in ${delay / 1000}s. Attempt ${this.state.restartAttempt}.`,
      'app',
      'SYSTEM',
    )
    this.restartTimer = setTimeout(() => {
      this.restartTimer = undefined
      if (!this.settings.data.settings.autoRestart || this.active) return
      void action().catch((error: unknown) => {
        this.logs.add(errorMessage(error, String(error)), 'app', 'ERROR')
        this.scheduleRestart()
      })
    }, delay)
  }

  dispose(): void {
    this.upnpService.dispose()
    this.clearRestartTimer()
  }
}
