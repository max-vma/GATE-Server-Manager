import fs from 'node:fs/promises'
import path from 'node:path'

import { isServerActive, type ServerState } from '../../shared/types'
import { executable, logs as logsPath } from '../abiotic'
import { atomicWrite, exists } from '../infra/filesystem'
import type { LogService } from '../logging'
import { UPnPService } from '../network/upnp'
import type { ProcessDriver, ProcessIdentity } from '../process-driver'
import type { SettingsService } from '../settings'
import { AppError, invariant } from '../utils/errors'
import {
  exitOutcome,
  GRACEFUL_UNCONFIRMED_MESSAGE,
  launchConfigOf,
  matchProcess,
  readyState,
  sameProcess,
  SPAWN_GRACE_MS,
  startFailureState,
  STOPPED_STATE,
} from './policy'
import { recoverProcess } from './recovery'
import { RestartScheduler } from './restart-scheduler'

export class ServerProcessService {
  readonly upnpService = new UPnPService()

  state: ServerState = { status: 'not_installed', ready: false, restartAttempt: 0 }

  identity?: ProcessIdentity

  private launchedAt = 0

  private launchedPid?: number

  private stopping = false

  private launching = false

  private record: string

  private restartScheduler: RestartScheduler

  restartAction?: () => Promise<void>

  private lifetime = new AbortController()

  constructor(
    private settings: SettingsService,
    private driver: ProcessDriver,
    private logs: LogService,
    private emit: (state: ServerState) => void,
  ) {
    this.record = path.join(settings.root, 'process.json')
    this.restartScheduler = new RestartScheduler({
      settings,
      logs,
      active: () => this.active,
      state: () => this.state,
      setState: (state) => this.setState(state),
      action: () => this.restartAction?.(),
    })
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
    this.restartScheduler.clear()
    this.identity = undefined
    this.launchedPid = undefined
    this.stopping = false
    this.setState({ ready: false, pid: undefined, startedAt: undefined, launchConfig: undefined })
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
        if (recovered.launchConfig && !this.lifetime.signal.aborted)
          this.upnpService.start(recovered.launchConfig)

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
    this.lifetime.signal.throwIfAborted()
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
      this.lifetime.signal.throwIfAborted()
      this.launchedPid = await this.driver.launch(this.root, config, this.lifetime.signal)
      this.logs.tail(logsPath(this.root))
      this.logs.add('Server process started. Awaiting Query confirmation.', 'app', 'SYSTEM')
      this.setState({
        pid: this.launchedPid,
        startedAt: this.launchedAt,
        launchConfig: launchConfigOf(config),
        message: 'Process started; readiness not yet confirmed.',
      })
      if (!this.lifetime.signal.aborted) this.upnpService.start(config)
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
    if (!manual && this.restartAction && !this.lifetime.signal.aborted)
      this.restartScheduler.schedule()
  }

  markReady(ready: boolean): void {
    if (!this.identity || this.stopping || this.lifetime.signal.aborted) return
    this.setState(readyState(ready))
  }

  stop(): Promise<void> {
    return Promise.reject(new AppError('GRACEFUL_UNCONFIRMED', GRACEFUL_UNCONFIRMED_MESSAGE))
  }

  async forceStop(): Promise<void> {
    this.restartScheduler.clear()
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

  dispose(): void {
    this.lifetime.abort(new AppError('BACKEND_STOPPING', 'Manager is shutting down.'))
    this.upnpService.dispose()
    this.restartScheduler.clear()
  }
}
