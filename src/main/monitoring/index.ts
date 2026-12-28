import os from 'node:os'

import type { Metrics, PlayersInfo } from '../../shared/types'
import type { LogService } from '../logging'
import { queryPlayers } from '../network'
import type { ProcessIdentity } from '../process-driver'
import type { ServerProcessService } from '../server'
import type { SettingsService } from '../settings'
import { errorMessage } from '../utils/errors'

const HISTORY_LIMIT = 180
const QUERY_INTERVAL_MS = 8000
const PERCENT_SCALE = 100000

function emptyPlayers(): PlayersInfo {
  return { available: false, players: [], count: null, max: null }
}

export class MonitoringService {
  history: Metrics[] = []

  players: PlayersInfo = emptyPlayers()

  private timer?: NodeJS.Timeout

  private running = false

  private disposed = false

  private last?: { time: number; cpu: number; pid: number }

  private queryAt = 0

  private inFlight = Promise.resolve()

  constructor(
    private server: ServerProcessService,
    private settings: SettingsService,
    private logs: LogService,
    private emit: (metrics: Metrics) => void,
  ) {}

  start(): void {
    this.disposed = false
    this.inFlight = this.collect()
  }

  private async collect(): Promise<void> {
    if (this.running || this.disposed) return
    this.running = true

    try {
      await this.record()
    } catch (error) {
      this.logs.add(`Monitoring: ${errorMessage(error, String(error))}`, 'app', 'WARNING')
    } finally {
      this.running = false
      this.scheduleNext()
    }
  }

  private async record(): Promise<void> {
    const identity = await this.server.inspect()
    const time = Date.now()
    const metric = this.createMetric(time, identity)

    if (identity) await this.withProcess(identity, time, metric)
    else this.resetProcess()

    this.history.push(metric)
    if (this.history.length > HISTORY_LIMIT) this.history.shift()
    this.emit(metric)
  }

  private createMetric(time: number, identity?: ProcessIdentity): Metrics {
    return {
      time,
      cpu: null,
      memory: identity?.memory ?? null,
      uptime: identity ? Math.max(0, time - Date.parse(identity.created)) : null,
      players: null,
      maxPlayers: null,
    }
  }

  private async withProcess(
    identity: ProcessIdentity,
    time: number,
    metric: Metrics,
  ): Promise<void> {
    metric.cpu = this.cpuPercent(identity, time)
    this.last = { pid: identity.pid, cpu: identity.cpuSeconds, time }

    if (time - this.queryAt > QUERY_INTERVAL_MS) {
      this.queryAt = time
      this.players = await queryPlayers(
        this.server.state.launchConfig?.queryPort ?? this.settings.data.config.queryPort,
      )
      this.server.markReady(this.players.available)
    }

    metric.players = this.players.count
    metric.maxPlayers = this.players.max
  }

  private cpuPercent(identity: ProcessIdentity, time: number): number | null {
    if (this.last?.pid !== identity.pid) return null
    const elapsed = time - this.last.time

    return Math.max(
      0,
      Math.min(
        100,
        ((identity.cpuSeconds - this.last.cpu) * PERCENT_SCALE) / (elapsed * os.cpus().length),
      ),
    )
  }

  private resetProcess(): void {
    this.last = undefined
    this.players = emptyPlayers()
  }

  private scheduleNext(): void {
    if (this.disposed) return
    this.timer = setTimeout(() => {
      this.inFlight = this.collect()
    }, this.settings.preferences.monitoringIntervalSeconds * 1000)
  }

  dispose(): void {
    this.disposed = true
    if (this.timer) clearTimeout(this.timer)
  }

  async stop(): Promise<void> {
    this.dispose()
    await this.inFlight
  }
}
