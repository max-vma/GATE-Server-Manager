import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { LogService } from '../src/main/logging'
import { RestartScheduler } from '../src/main/server/restart-scheduler'
import { SettingsService } from '../src/main/settings'
import type { ServerState } from '../src/shared/types'
import { testSecrets } from './fixtures/storage'

let scheduler: RestartScheduler
let settings: SettingsService
let state: ServerState
let active: boolean
let action: ReturnType<typeof vi.fn<() => Promise<void>>>
let logs: Pick<LogService, 'add'>

beforeEach(() => {
  vi.useFakeTimers()
  // These settings are never loaded or written; no actual data directory is used.
  settings = new SettingsService('unused-fixture', testSecrets)
  settings.data.settings.autoRestart = true
  settings.data.settings.restartAttempts = 3
  state = { status: 'crashed', ready: false, restartAttempt: 0 }
  active = false
  action = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
  logs = { add: vi.fn() }
  scheduler = new RestartScheduler({
    settings,
    logs,
    state: () => state,
    active: () => active,
    setState: (change) => {
      state = { ...state, ...change }
    },
    action: () => action(),
  })
})

afterEach(() => {
  scheduler.clear()
  vi.useRealTimers()
})

describe('canonical restart scheduler', () => {
  it('retries failed actions with bounded backoff and stops at the configured limit', async () => {
    action.mockRejectedValue(new Error('fixture failure'))
    scheduler.schedule()
    expect(state.restartAttempt).toBe(1)
    await vi.advanceTimersByTimeAsync(5000)
    expect(state.restartAttempt).toBe(2)
    await vi.advanceTimersByTimeAsync(10000)
    expect(state.restartAttempt).toBe(3)
    await vi.advanceTimersByTimeAsync(20000)
    await vi.advanceTimersByTimeAsync(120000)
    expect(action).toHaveBeenCalledTimes(3)
    expect(logs.add).toHaveBeenCalledWith('Automatic restart limit reached.', 'app', 'WARNING')
  })

  it.each(['active', 'disabled', 'disposed'])(
    'rechecks live state or cancellation at timeout: %s',
    async (mode) => {
      scheduler.schedule()
      if (mode === 'active') active = true
      if (mode === 'disabled') settings.data.settings.autoRestart = false
      if (mode === 'disposed') scheduler.clear()
      await vi.advanceTimersByTimeAsync(120000)
      expect(action).not.toHaveBeenCalled()
    },
  )

  it('does not schedule duplicate timers', async () => {
    scheduler.schedule()
    scheduler.schedule()
    await vi.advanceTimersByTimeAsync(120000)
    expect(action).toHaveBeenCalledOnce()
  })
})
