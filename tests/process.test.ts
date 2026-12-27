import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { executable } from '../src/main/abiotic'
import { atomicWrite } from '../src/main/infra/filesystem'
import { LogService } from '../src/main/logging'
import { ServerProcessService } from '../src/main/server'
import { SettingsService } from '../src/main/settings'
import { ControlledDriver } from './fixtures/controlled-driver'
import { temporaryDirectory } from './fixtures/temporary-directory'

vi.mock('electron-log/main', () => ({ default: { info: vi.fn() } }))
vi.mock('../src/main/network/upnp', () => ({
  UPnPService: class {
    start = vi.fn()

    stop = vi.fn()

    dispose = vi.fn()
  },
}))
let temp: string
let logger: LogService
let server: ServerProcessService
let driver: ControlledDriver
let settings: SettingsService
beforeEach(async () => {
  temp = await temporaryDirectory('gate-process-')
  settings = new SettingsService(path.join(temp, 'prefs'), {
    isAvailable: async () => false,
    encrypt: async () => {
      throw new Error('unavailable')
    },
    decrypt: async () => '',
  })
  await settings.commit({ ...settings.data, directory: path.join(temp, 'server') })
  await atomicWrite(executable(settings.data.directory!), 'fixture: never executed')
  logger = new LogService(() => {})
  driver = new ControlledDriver()
  server = new ServerProcessService(settings, driver, logger, () => {})
  await server.initialize()
})
afterEach(async () => {
  server.dispose()
  logger.dispose()
  await driver.crash()
  await fs.rm(temp, { recursive: true, force: true })
})
describe('real controlled child lifecycle', () => {
  it('recovers a confirmed process after manager restart but waits for Query readiness', async () => {
    await server.start()
    const identity = await server.inspect()
    server.markReady(true)
    server.dispose()
    server = new ServerProcessService(settings, driver, logger, () => {})
    const upnpStart = vi.spyOn(server.upnpService, 'start')
    const upnpStop = vi.spyOn(server.upnpService, 'stop')

    await server.initialize()
    expect(server.identity).toEqual(identity)
    expect(server.state).toMatchObject({ status: 'starting', ready: false, pid: identity!.pid })
    expect(upnpStart).toHaveBeenCalledWith(server.state.launchConfig)
    await server.forceStop()
    expect(upnpStop).toHaveBeenCalledOnce()
  })

  it('does not adopt a reused PID from a persisted record', async () => {
    await server.start()
    await server.inspect()
    server.dispose()
    driver.identity = { ...driver.identity!, created: '2099-01-01T00:00:00.000Z' }
    server = new ServerProcessService(settings, driver, logger, () => {})
    await server.initialize()
    expect(server.state).toMatchObject({ status: 'unknown', ready: false })
    expect(server.identity).toBeUndefined()
    await expect(server.forceStop()).rejects.toMatchObject({ code: 'IDENTITY_UNCONFIRMED' })
    expect(driver.ended).toBe(false)
  })

  it('clears stale readiness and identity when reinitializing after process exit', async () => {
    await server.start()
    await server.inspect()
    server.markReady(true)
    await driver.crash()
    await server.initialize()
    expect(server.state).toMatchObject({ status: 'stopped', ready: false, pid: undefined })
    expect(server.identity).toBeUndefined()
  })

  it('does not equate spawn with readiness, prevents double start, persists identity', async () => {
    expect(server.state.status).toBe('stopped')
    await server.start()
    expect(server.state.status).toBe('starting')
    expect(server.state.ready).toBe(false)
    await expect(server.start()).rejects.toMatchObject({ code: 'SERVER_ACTIVE' })
    const identity = await server.inspect()
    expect(identity?.pid).toBe(driver.child!.pid)
    const persisted = JSON.parse(
      await fs.readFile(path.join(temp, 'prefs', 'process.json'), 'utf8'),
    ) as { pid: number }
    expect(persisted.pid).toBe(identity!.pid)
    server.markReady(true)
    expect(server.state.status).toBe('running')
    await expect(server.stop()).rejects.toMatchObject({ code: 'GRACEFUL_UNCONFIRMED' })
    expect(server.state.status).toBe('running')
    await server.forceStop()
    expect(server.state.status).toBe('stopped')
  })
  it('detects an unexpected process exit', async () => {
    await server.start()
    await server.inspect()
    await driver.crash()
    await server.inspect()
    expect(server.state.status).toBe('crashed')
    expect(server.state.pid).toBeUndefined()
    expect(logger.lines.some((line) => line.level === 'ERROR')).toBe(true)
  })
  it('refuses to terminate a reused PID', async () => {
    await server.start()
    await server.inspect()
    driver.identity = { ...driver.identity!, created: '2099-01-01T00:00:00.000Z' }
    await expect(server.forceStop()).rejects.toMatchObject({ code: 'IDENTITY_CHANGED' })
    expect(driver.ended).toBe(false)
  })
})

describe('unconfirmed stop fallback', () => {
  it('rejects stop without signalling or changing readiness', async () => {
    await server.start()
    await server.inspect()
    server.markReady(true)
    const state = { ...server.state }
    const terminate = vi.spyOn(driver, 'terminate')
    await expect(server.stop()).rejects.toMatchObject({ code: 'GRACEFUL_UNCONFIRMED' })
    expect(server.state).toEqual(state)
    expect(terminate).not.toHaveBeenCalled()
    expect(driver.ended).toBe(false)
  })

  it('refuses to stop when identity is not confirmed', async () => {
    await server.start()
    // Don't call inspect() to confirm identity
    await expect(server.stop()).rejects.toMatchObject({ code: 'GRACEFUL_UNCONFIRMED' })
    expect(driver.ended).toBe(false)
  })

  it('refuses to stop when process identity has changed', async () => {
    await server.start()
    await server.inspect()
    server.markReady(true)
    driver.identity = { ...driver.identity!, created: '2099-01-01T00:00:00.000Z' }
    await expect(server.stop()).rejects.toMatchObject({ code: 'GRACEFUL_UNCONFIRMED' })
    expect(driver.ended).toBe(false)
  })

  it('forceStop still works independently', async () => {
    await server.start()
    await server.inspect()
    server.markReady(true)
    await server.forceStop()
    expect(server.state.status).toBe('stopped')
    expect(driver.ended).toBe(true)
  })
})
