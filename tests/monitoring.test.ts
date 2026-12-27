import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LogService } from '../src/main/logging'
import { MonitoringService } from '../src/main/monitoring'
import { queryPlayers } from '../src/main/network'
import type { ProcessDriver } from '../src/main/process-driver'
import { ServerProcessService } from '../src/main/server'
import { SettingsService } from '../src/main/settings'
import { defaultServerConfig } from '../src/shared/schemas'
import { testSecrets } from './fixtures/storage'

vi.mock('electron-log/main', () => ({ default: { info: vi.fn() } }))
vi.mock('../src/main/network', () => ({ queryPlayers: vi.fn() }))

let server: ServerProcessService
let monitoring: MonitoringService
let logger: LogService
const identity = {
  pid: 42,
  executable: 'synthetic-server.exe',
  created: '2026-01-01T00:00:00Z',
  cpuSeconds: 0,
  memory: 1234,
}

beforeEach(() => {
  vi.useFakeTimers()
  const settings = new SettingsService('unused-fixture', testSecrets)
  const driver: ProcessDriver = { inspect: vi.fn(), launch: vi.fn(), terminate: vi.fn() }
  logger = new LogService(() => {})
  server = new ServerProcessService(settings, driver, logger, () => {})
  server.identity = identity
  server.setState({
    status: 'starting',
    launchConfig: { ...defaultServerConfig, queryPort: 28016 },
  })
  vi.spyOn(server, 'inspect').mockResolvedValue(identity)
  monitoring = new MonitoringService(server, settings, logger, () => {})
})

afterEach(() => {
  monitoring.dispose()
  server.dispose()
  logger.dispose()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('runtime monitoring readiness', () => {
  it('marks readiness only on a successful Query response and uses launch-time ports', async () => {
    vi.mocked(queryPlayers).mockResolvedValueOnce({
      available: false,
      players: [],
      count: null,
      max: null,
    })
    monitoring.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(server.state).toMatchObject({ status: 'starting', ready: false })
    expect(queryPlayers).toHaveBeenCalledWith(28016)
    vi.mocked(queryPlayers).mockResolvedValue({ available: true, players: [], count: 2, max: 6 })
    await vi.advanceTimersByTimeAsync(10000)
    expect(server.state).toMatchObject({ status: 'running', ready: true })
    expect(monitoring.history.at(-1)).toMatchObject({ players: 2, maxPlayers: 6, memory: 1234 })
  })

  it('does not query or claim readiness without confirmed process identity', async () => {
    server.identity = undefined
    const inspect = vi.spyOn(server, 'inspect').mockResolvedValue(undefined)
    monitoring.start()
    await vi.advanceTimersByTimeAsync(0)
    expect(queryPlayers).not.toHaveBeenCalled()
    expect(server.state.ready).toBe(false)
    expect(monitoring.history.at(-1)).toMatchObject({ cpu: null, memory: null, players: null })
    monitoring.dispose()
    await vi.advanceTimersByTimeAsync(60000)
    expect(inspect).toHaveBeenCalledOnce()
  })
})
