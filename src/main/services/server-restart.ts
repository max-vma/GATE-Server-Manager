import { errorMessage } from '../utils/errors'
import type { LogService } from './logging'
import { restartDelay } from './server-policy'
import type { SettingsService } from './settings'

export interface RestartScheduler {
  clearRestartTimer(): void
  scheduleRestart(state: { restartAttempt: number; status: string }, active: boolean): void
  dispose(): void
}

export function createRestartScheduler(
  settings: SettingsService,
  logs: LogService,
  action: (() => Promise<void>) | undefined,
  setState: (state: Partial<{ restartAttempt: number }>) => void,
): RestartScheduler {
  let restartTimer: NodeJS.Timeout | undefined

  function clearRestartTimer(): void {
    if (!restartTimer) return
    clearTimeout(restartTimer)
    restartTimer = undefined
  }

  function scheduleRestart(
    state: { restartAttempt: number; status: string },
    active: boolean,
  ): void {
    const prefs = settings.data.settings

    if (!prefs.autoRestart || !action) return
    const delay = restartDelay(state.restartAttempt, prefs.restartAttempts)

    if (delay === null) {
      logs.add('Лимит автоматических перезапусков исчерпан.', 'app', 'WARNING')

      return
    }

    setState({ restartAttempt: state.restartAttempt + 1 })
    logs.add(
      `Повторный запуск через ${delay / 1000} с. Попытка ${state.restartAttempt}.`,
      'app',
      'SYSTEM',
    )
    restartTimer = setTimeout(() => {
      restartTimer = undefined
      if (!settings.data.settings.autoRestart || active) return
      void action().catch((error: unknown) => {
        logs.add(errorMessage(error, String(error)), 'app', 'ERROR')
        scheduleRestart({ restartAttempt: state.restartAttempt + 1, status: state.status }, active)
      })
    }, delay)
  }

  function dispose(): void {
    clearRestartTimer()
  }

  return { clearRestartTimer, scheduleRestart, dispose }
}
