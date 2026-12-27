import type { ServerState } from '../../shared/types'
import type { LogService } from '../logging'
import type { SettingsService } from '../settings'
import { errorMessage } from '../utils/errors'
import { restartDelay } from './policy'

interface RestartDependencies {
  settings: SettingsService
  logs: Pick<LogService, 'add'>
  active: () => boolean
  state: () => ServerState
  setState: (state: Partial<ServerState>) => void
  action: () => Promise<void> | undefined
}

export class RestartScheduler {
  private timer?: NodeJS.Timeout

  constructor(private deps: RestartDependencies) {}

  clear(): void {
    if (this.timer) clearTimeout(this.timer)
    this.timer = undefined
  }

  schedule(): void {
    this.clear()
    const { settings, logs } = this.deps
    const state = this.deps.state()

    if (!settings.data.settings.autoRestart || this.deps.active()) return
    const delay = restartDelay(state.restartAttempt, settings.data.settings.restartAttempts)

    if (delay === null) {
      logs.add('Automatic restart limit reached.', 'app', 'WARNING')

      return
    }

    this.deps.setState({ restartAttempt: state.restartAttempt + 1 })
    logs.add(
      `Restarting in ${delay / 1000}s. Attempt ${state.restartAttempt + 1}.`,
      'app',
      'SYSTEM',
    )
    this.timer = setTimeout(() => {
      this.timer = undefined
      if (!settings.data.settings.autoRestart || this.deps.active()) return
      void this.deps.action()?.catch((error: unknown) => {
        logs.add(errorMessage(error), 'app', 'ERROR')
        this.schedule()
      })
    }, delay)
  }
}
