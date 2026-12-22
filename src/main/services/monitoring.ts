import os from 'node:os'
import type { Metrics, PlayersInfo } from '../../shared/types'
import type { ServerProcessService } from './server'
import type { SettingsService } from './settings'
import type { LogService } from './logging'
import { queryPlayers } from './network'
export class MonitoringService {
  history: Metrics[] = []
  players: PlayersInfo = { available: false, players: [], count: null, max: null }
  private timer?: NodeJS.Timeout
  private running = false
  private disposed = false
  private last?: { time: number; cpu: number; pid: number }
  private queryAt = 0
  constructor(private server: ServerProcessService, private settings: SettingsService, private logs: LogService, private emit: (metrics: Metrics) => void) {}
  start(): void { this.disposed = false; void this.collect() }
  private async collect(): Promise<void> {
    if (this.running || this.disposed) return
    this.running = true
    try {
      const identity = await this.server.inspect(); const time = Date.now()
      const metric: Metrics = { time, cpu: null, memory: identity?.memory ?? null, uptime: identity ? Math.max(0, time - Date.parse(identity.created)) : null, players: null, maxPlayers: null }
      if (identity) {
        if (this.last?.pid === identity.pid) metric.cpu = Math.max(0, Math.min(100, (identity.cpuSeconds - this.last.cpu) * 100000 / ((time - this.last.time) * os.cpus().length)))
        this.last = { pid: identity.pid, cpu: identity.cpuSeconds, time }
        if (time - this.queryAt > 8000) { this.queryAt = time; this.players = await queryPlayers(this.server.state.launchConfig?.queryPort ?? this.settings.data.config.queryPort); this.server.markReady(this.players.available) }
        metric.players = this.players.count; metric.maxPlayers = this.players.max
      } else { this.last = undefined; this.players = { available: false, players: [], count: null, max: null } }
      this.history.push(metric); if (this.history.length > 180) this.history.shift(); this.emit(metric)
    } catch (error) { this.logs.add(`Мониторинг: ${error instanceof Error ? error.message : String(error)}`, 'app', 'WARNING') }
    finally { this.running = false; if (!this.disposed) this.timer = setTimeout(() => { void this.collect() }, this.settings.data.settings.monitoringIntervalSeconds * 1000) }
  }
  dispose(): void { this.disposed = true; if (this.timer) clearTimeout(this.timer) }
}
