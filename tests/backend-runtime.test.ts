import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { headlessActions } from '../src/backend/headless-actions'
import { executable, saved } from '../src/main/abiotic'
import type { ApplicationDependencies } from '../src/main/application-dependencies'
import { acquireDataDirectory } from '../src/main/data-directory-lock'
import { atomicWrite, exists } from '../src/main/infra/filesystem'
import { LogService } from '../src/main/logging'
import { RotatingFileSink } from '../src/main/logging/file-sink'
import { type ApplicationRuntime, startApplication } from '../src/main/runtime'
import { SettingsService } from '../src/main/settings'
import { AppError } from '../src/main/utils/errors'
import { silentDesktop } from './fixtures/application'
import { ControlledDriver } from './fixtures/controlled-driver'
import { testSecrets, unavailableSecrets } from './fixtures/storage'
import { temporaryDirectory } from './fixtures/temporary-directory'

vi.mock('../src/main/network', () => ({
  networkInfo: vi.fn(async () => ({ conflicts: [] })),
  queryPlayers: vi.fn(async () => ({ available: false, players: [], count: null, max: null })),
}))
vi.mock('../src/main/network/upnp', () => ({
  UPnPService: class {
    start = vi.fn()

    stop = vi.fn()

    dispose = vi.fn()
  },
}))

describe.skipIf(process.platform !== 'win32')('independent Windows runtime', () => {
  let temp: string
  let dataDirectory: string
  let root: string
  let driver: ControlledDriver
  let runtime: ApplicationRuntime | undefined

  function dependencies(overrides: Partial<ApplicationDependencies> = {}): ApplicationDependencies {
    return {
      dataDirectory,
      steamDirectory: path.join(temp, 'steamcmd'),
      version: 'fixture-version',
      protectedDirectories: [],
      processDriver: driver,
      secrets: testSecrets,
      logger: new LogService(
        () => {},
        new RotatingFileSink({ directory: path.join(dataDirectory, 'logs') }),
      ),
      emit: () => {},
      desktop: silentDesktop,
      ...overrides,
    }
  }

  beforeEach(async () => {
    temp = await temporaryDirectory('gate-runtime-')
    dataDirectory = path.join(temp, 'Данные менеджера')
    root = path.join(temp, 'Сервер')
    driver = new ControlledDriver()
    const settings = new SettingsService(dataDirectory, testSecrets)
    await settings.commit({ ...settings.data, directory: root })
    await atomicWrite(executable(root), 'synthetic executable: never executed')
  })

  afterEach(async () => {
    await runtime?.shutdown()
    runtime = undefined
    await driver.crash()
    vi.restoreAllMocks()
    await fs.rm(temp, { recursive: true, force: true })
  })

  it('protects canonical data ownership, releases it on exit and permits independent data roots', async () => {
    runtime = await startApplication(dependencies())
    expect(runtime.application.info().version).toBe('fixture-version')
    await expect(
      startApplication(dependencies({ dataDirectory: dataDirectory.toUpperCase() })),
    ).rejects.toMatchObject({ code: 'DATA_DIRECTORY_BUSY' })
    const other = await acquireDataDirectory(path.join(temp, 'other'))
    await other.release()
    await runtime.shutdown()
    runtime = await startApplication(dependencies())
    expect(runtime.application.server.state.status).toBe('stopped')
  })

  it('leaves a confirmed fixture child alive and recovers management after runtime restart', async () => {
    runtime = await startApplication(dependencies())
    await runtime.application.commands.execute('server.start', undefined)
    const identity = await runtime.application.server.inspect()
    expect(identity).toBeDefined()
    await runtime.shutdown()
    expect(driver.ended).toBe(false)
    expect(await exists(path.join(dataDirectory, 'process.json'))).toBe(true)
    runtime = await startApplication(dependencies())
    expect(runtime.application.server.identity).toEqual(identity)
    expect(runtime.application.server.state).toMatchObject({ status: 'starting', ready: false })
    await runtime.application.server.forceStop()
    expect(driver.ended).toBe(true)
  })

  it('uses real backup/restore and configuration services with no Electron host', async () => {
    runtime = await startApplication(
      dependencies({ desktop: { ...silentDesktop, confirm: async () => true } }),
    )
    const core = runtime.application
    const file = path.join(saved(root), 'fixture.ini')
    await atomicWrite(file, '; preserved')
    const backup = await core.commands.execute('backups.create', undefined)
    await atomicWrite(file, '; changed')
    await core.commands.execute('backups.restore', backup.id)
    expect(await fs.readFile(file, 'utf8')).toBe('; preserved')
    const sandbox = await core.commands.execute('sandbox.get', undefined)
    await core.commands.execute('sandbox.save', {
      revision: sandbox.revision,
      values: { HardcoreMode: true },
    })
    expect((await core.configuration.getSandbox()).values.HardcoreMode).toBe('True')
    await expect(core.commands.execute('worlds.copy', '../escape')).rejects.toMatchObject({
      code: 'VALIDATION',
    })
  })

  it('cancels an owned operation, drains it before releasing ownership, and rejects new writes', async () => {
    runtime = await startApplication(dependencies())
    const core = runtime.application
    let finish: (() => void) | undefined
    vi.spyOn(core.steam, 'run').mockImplementation(
      () =>
        new Promise<void>((_resolve, reject) => {
          finish = () => reject(new AppError('CANCELLED', 'fixture cancelled'))
        }),
    )
    vi.spyOn(core.steam, 'cancel').mockImplementation(() => {
      finish?.()
    })
    const running = core.commands.result('installation.update', undefined)
    await vi.waitFor(() => expect(finish).toBeDefined())
    const shutdown = runtime.shutdown()
    expect(await core.commands.result('server.start', undefined)).toMatchObject({
      ok: false,
      error: { code: 'BACKEND_STOPPING' },
    })
    expect(await running).toMatchObject({ ok: false, error: { code: 'CANCELLED' } })
    await shutdown
    const lease = await acquireDataDirectory(dataDirectory)
    await lease.release()
    expect(runtime.shutdown()).toBe(shutdown)
  })

  it('does not start SteamCMD after shutdown begins during pre-update backup', async () => {
    await atomicWrite(path.join(saved(root), 'fixture.ini'), '; fixture')
    runtime = await startApplication(dependencies())
    const core = runtime.application
    let release: (() => void) | undefined
    const backup = await core.backups.create('manual')
    vi.spyOn(core.backups, 'create').mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => resolve(backup)
        }),
    )
    const run = vi
      .spyOn(core.steam, 'run')
      .mockRejectedValue(new Error('Unexpected SteamCMD attempt'))
    const updating = core.commands.result('installation.update', undefined)
    await vi.waitFor(() => expect(release).toBeDefined())
    const shutdown = runtime.shutdown()
    await expect(acquireDataDirectory(dataDirectory)).rejects.toMatchObject({
      code: 'DATA_DIRECTORY_BUSY',
    })
    release!()
    expect(await updating).toMatchObject({ ok: false, error: { code: 'BACKEND_STOPPING' } })
    await shutdown
    expect(run).not.toHaveBeenCalled()
  })

  it('releases the lease on failed initialization and never silently clears an unavailable secret', async () => {
    const settings = new SettingsService(dataDirectory, testSecrets)
    await settings.load()
    await settings.saveConfig({ ...settings.getConfig(), password: 'fixture-secret' })
    runtime = await startApplication(
      dependencies({ secrets: unavailableSecrets, desktop: headlessActions }),
    )
    expect(runtime.application.settings.secretLocked).toBe(true)
    expect(await runtime.application.commands.result('server.start', undefined)).toMatchObject({
      ok: false,
      error: { code: 'SECRET_LOCKED' },
    })
    expect(
      await runtime.application.commands.result('installation.selectDirectory', undefined),
    ).toMatchObject({ ok: false, error: { code: 'DESKTOP_UNAVAILABLE' } })
    expect(
      await runtime.application.commands.result('settings.save', {
        ...runtime.application.settings.preferences,
        launchAtLogin: true,
      }),
    ).toMatchObject({ ok: false, error: { code: 'DESKTOP_UNAVAILABLE' } })
    expect(runtime.application.settings.preferences.launchAtLogin).toBe(false)
    await runtime.shutdown()
    vi.spyOn(driver, 'inspect').mockRejectedValueOnce(new Error('fixture failure'))
    await expect(startApplication(dependencies())).rejects.toThrow('fixture failure')
    runtime = await startApplication(dependencies())
  })

  it('does not launch a child when shutdown begins during process inspection', async () => {
    runtime = await startApplication(dependencies())
    const core = runtime.application
    const inspect = vi.spyOn(driver, 'inspect')
    let release: (() => void) | undefined
    inspect.mockResolvedValueOnce([]).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => resolve([])
        }),
    )
    const launch = vi.spyOn(driver, 'launch')
    const starting = core.commands.result('server.start', undefined)
    await vi.waitFor(() => expect(release).toBeDefined())
    const shutdown = runtime.shutdown()
    release!()
    expect(await starting).toMatchObject({ ok: false, error: { code: 'BACKEND_STOPPING' } })
    await shutdown
    expect(launch).not.toHaveBeenCalled()
  })
})
