import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { executable, logs, saved } from '../src/main/abiotic'
import { Application } from '../src/main/application'
import { commandPolicy } from '../src/main/commands/contracts'
import { atomicWrite } from '../src/main/infra/filesystem'
import { prepareInstallationTarget } from '../src/main/installation-target'
import { LogService } from '../src/main/logging'
import { WindowsProcessDriver } from '../src/main/process-driver'
import { AppError } from '../src/main/utils/errors'
import { inputs } from '../src/shared/contracts'
import { silentDesktop } from './fixtures/application'
import { ControlledDriver } from './fixtures/controlled-driver'
import { testSecrets } from './fixtures/storage'
import { temporaryDirectory } from './fixtures/temporary-directory'

vi.mock('../src/main/network', () => ({
  networkInfo: vi.fn(async () => ({ conflicts: [] })),
  queryPlayers: vi.fn(),
}))
vi.mock('../src/main/network/upnp', () => ({
  UPnPService: class {
    start = vi.fn()

    stop = vi.fn()

    dispose = vi.fn()
  },
}))

let temp: string
let core: Application
let driver: ControlledDriver

beforeEach(async () => {
  temp = await temporaryDirectory('gate-commands-')
  driver = new ControlledDriver()
  vi.spyOn(WindowsProcessDriver.prototype, 'inspect').mockImplementation(() => driver.inspect())
  vi.spyOn(WindowsProcessDriver.prototype, 'launch').mockImplementation((root) =>
    driver.launch(root),
  )
  vi.spyOn(WindowsProcessDriver.prototype, 'terminate').mockImplementation((id) =>
    driver.terminate(id),
  )
  core = new Application({
    dataDirectory: path.join(temp, 'prefs'),
    steamDirectory: path.join(temp, 'steamcmd'),
    version: '0.1.0',
    protectedDirectories: [],
    processDriver: new WindowsProcessDriver('unused-fixture'),
    secrets: testSecrets,
    logger: new LogService(() => {}),
    emit: () => {},
    desktop: silentDesktop,
  })
  await core.settings.commit({ ...core.settings.data, directory: path.join(temp, 'server') })
  await atomicWrite(executable(core.root), 'fixture: never executed')
  await core.server.initialize()
})

afterEach(async () => {
  core.dispose()
  await driver.crash()
  vi.restoreAllMocks()
  await fs.rm(temp, { recursive: true, force: true })
})

describe('shared command execution on real application services', () => {
  it('does not apply OS settings when an external settings edit rejects the transaction', async () => {
    const apply = vi.spyOn(silentDesktop, 'applySettings')
    await fs.writeFile(
      path.join(core.settings.root, 'settings.json'),
      JSON.stringify({
        ...core.settings.data,
        config: { ...core.settings.data.config, name: 'external fixture edit' },
      }),
    )
    expect(
      await core.commands.result('settings.save', {
        ...core.settings.preferences,
        launchAtLogin: true,
      }),
    ).toMatchObject({ ok: false, error: { code: 'EXTERNAL_CHANGE' } })
    expect(apply).not.toHaveBeenCalled()
  })

  it('requires a known password before update-before-start can touch installation files', async () => {
    await core.settings.commit({
      ...core.settings.data,
      passwordRequired: true,
      backend: { ...core.settings.data.backend, updateBeforeStart: true },
    })
    const install = vi
      .spyOn(core.steam, 'run')
      .mockRejectedValue(new Error('Unexpected installation attempt'))
    expect(await core.commands.result('server.start', undefined)).toMatchObject({
      ok: false,
      error: { code: 'SECRET_LOCKED' },
    })
    expect(install).not.toHaveBeenCalled()
  })

  it('marks an attached existing installation as requiring password confirmation', async () => {
    vi.spyOn(silentDesktop, 'pickDirectory').mockResolvedValue(core.root)
    await core.commands.execute('installation.detectExistingServer', undefined)
    expect(core.settings.secretLocked).toBe(true)
    expect(core.settings.data.passwordRequired).toBe(true)
  })

  it('validates before invoking services and exposes no internal commands in public contracts', async () => {
    const save = vi.spyOn(core.settings, 'saveConfig')
    const invalid = await core.commands.result('configuration.save', { command: 'whoami' })
    expect(invalid).toMatchObject({ ok: false, error: { code: 'VALIDATION' } })
    expect(save).not.toHaveBeenCalled()
    expect(core.lock.busy).toBe(false)
    expect(commandPolicy('installation.cancel')).toEqual({ locked: false, stopped: false })
    expect(commandPolicy('backups.scheduled')).toEqual({ locked: true, stopped: true })
    expect(Object.keys(inputs)).not.toContain('server.autorestart')
    expect(Object.keys(inputs)).not.toContain('backups.scheduled')
  })

  it('shares one lock with internal starts, reads and cancellation remain available', async () => {
    let finish: (() => void) | undefined
    const steam = vi.spyOn(core.steam, 'run').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    const cancel = vi.spyOn(core.steam, 'cancel')
    const ensure = vi.spyOn(core.server, 'ensureStopped')
    const installing = core.commands.result('installation.update', undefined)
    await vi.waitFor(() => expect(steam).toHaveBeenCalledOnce())
    expect(core.server.state.status).toBe('stopped')
    expect(await core.commands.result('server.autorestart', undefined)).toMatchObject({
      ok: false,
      error: { code: 'BUSY' },
    })
    expect(await core.commands.result('server.start', undefined)).toMatchObject({
      ok: false,
      error: { code: 'BUSY' },
    })
    expect(await core.commands.result('server.getStatus', undefined)).toMatchObject({ ok: true })
    expect(await core.commands.result('installation.cancel', undefined)).toEqual({
      ok: true,
      data: undefined,
    })
    expect(cancel).toHaveBeenCalledOnce()
    expect(ensure).toHaveBeenCalledTimes(2) // executor and compound install scenario
    finish!()
    expect(await installing).toMatchObject({ ok: true })
    expect(core.lock.busy).toBe(false)
  })

  it('normalizes and redacts failures and releases the lock for the next operation', async () => {
    core.logs.secrets = ['fixture-secret']
    vi.spyOn(core.steam, 'run')
      .mockResolvedValue(undefined)
      .mockRejectedValueOnce(new Error('path fixture-secret'))
    const result = await core.commands.result('installation.validate', undefined)
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'OPERATION_FAILED', details: 'path [REDACTED]' },
    })
    expect(core.logs.lines.map((line) => line.text).join()).not.toContain('fixture-secret')
    expect(core.lock.busy).toBe(false)
    await core.commands.execute('installation.validate', undefined)
    expect(core.settings.data.updatedAt).not.toBeNull()
  })

  it('redacts a newly supplied password even when saving the secret fails', async () => {
    const password = 'new-fixture-secret'
    vi.spyOn(core.settings, 'saveConfig').mockRejectedValue(
      new AppError('SECRET_UNAVAILABLE', `Cannot save ${password}`),
    )
    const result = await core.commands.result('configuration.save', {
      ...core.settings.getConfig(),
      password,
    })
    expect(JSON.stringify(result)).not.toContain(password)
    expect(core.logs.lines.map((line) => line.text).join()).not.toContain(password)
    expect(result).toMatchObject({ ok: false, error: { code: 'SECRET_UNAVAILABLE' } })
  })

  it('backs up Saved before update and records success only after verification', async () => {
    await atomicWrite(path.join(saved(core.root), 'unknown.ini'), '; valuable')
    const steam = vi.spyOn(core.steam, 'run').mockImplementation(async () => {
      expect((await core.backups.list()).map((backup) => backup.reason)).toEqual(['update'])
      expect(core.settings.data.updatedAt).toBeNull()
      expect(core.server.state.status).toBe('stopped')
    })
    await core.commands.execute('installation.update', undefined)
    expect(steam).toHaveBeenCalledWith(core.root, false)
    expect(core.settings.data.updatedAt).not.toBeNull()
    expect(core.server.state).toMatchObject({ status: 'stopped', ready: false })
  })

  it('does not mark failed or cancelled installations as successful and permits retry', async () => {
    await prepareInstallationTarget(core.root)
    await fs.rm(executable(core.root))
    const steam = vi
      .spyOn(core.steam, 'run')
      .mockRejectedValueOnce(new AppError('CANCELLED', 'cancelled'))
    expect(await core.commands.result('installation.install', undefined)).toMatchObject({
      ok: false,
      error: { code: 'CANCELLED' },
    })
    expect(core.settings.data.updatedAt).toBeNull()
    expect(core.server.state.status).toBe('not_installed')
    steam.mockImplementationOnce(async () => {
      await atomicWrite(executable(core.root), 'verified fixture')
    })
    await core.commands.execute('installation.install', undefined)
    expect(core.server.state.status).toBe('stopped')
  })

  it('detects external processes for manual and scheduled backups before touching Saved', async () => {
    await driver.launch(core.root)
    const backup = vi.spyOn(core.backups, 'create')
    expect(await core.commands.result('backups.scheduled', undefined)).toMatchObject({
      ok: false,
      error: { code: 'EXTERNAL_PROCESS' },
    })
    expect(await core.commands.result('backups.create', undefined)).toMatchObject({
      ok: false,
      error: { code: 'SERVER_ACTIVE' },
    })
    expect(backup).not.toHaveBeenCalled()
  })

  it('preserves the primary cancellation error if the final process check also fails', async () => {
    vi.spyOn(core.steam, 'run').mockRejectedValue(new AppError('CANCELLED', 'fixture cancellation'))
    vi.spyOn(core.server, 'initialize').mockRejectedValue(new Error('fixture inspection failure'))
    expect(await core.commands.result('installation.update', undefined)).toMatchObject({
      ok: false,
      error: { code: 'CANCELLED' },
    })
    expect(core.server.state).toMatchObject({ status: 'unknown', ready: false })
    expect(core.settings.data.updatedAt).toBeNull()
    expect(core.lock.busy).toBe(false)
  })

  it.each([
    { command: 'worlds.delete' as const, input: 'OtherWorld' },
    { command: 'backups.restore' as const, input: '11111111-1111-4111-8111-111111111111' },
  ])('rechecks external processes after confirmation: $command', async ({ command, input }) => {
    vi.spyOn(silentDesktop, 'confirm').mockImplementation(async () => {
      await driver.launch(core.root)
      return true
    })
    const remove = vi.spyOn(core.worlds, 'delete')
    const restore = vi.spyOn(core.backups, 'restore')
    expect(await core.commands.result(command, input)).toMatchObject({
      ok: false,
      error: { code: 'EXTERNAL_PROCESS' },
    })
    expect(remove).not.toHaveBeenCalled()
    expect(restore).not.toHaveBeenCalled()
  })

  it.each([
    { command: 'worlds.import' as const, input: undefined },
    { command: 'worlds.export' as const, input: 'Cascade' },
    { command: 'sandbox.import' as const, input: undefined },
  ])(
    'rechecks external processes after a native file dialog: $command',
    async ({ command, input }) => {
      const select = async (): Promise<string> => {
        await driver.launch(core.root)
        return path.join(temp, 'unused-selection')
      }
      vi.spyOn(silentDesktop, 'openDialog').mockImplementation(select)
      vi.spyOn(silentDesktop, 'saveDialog').mockImplementation(select)
      const importWorld = vi.spyOn(core.worlds, 'import')
      const exportWorld = vi.spyOn(core.worlds, 'export')
      const importSandbox = vi.spyOn(core.configuration, 'importSandbox')
      expect(await core.commands.result(command, input)).toMatchObject({
        ok: false,
        error: { code: 'EXTERNAL_PROCESS' },
      })
      expect(importWorld).not.toHaveBeenCalled()
      expect(exportWorld).not.toHaveBeenCalled()
      expect(importSandbox).not.toHaveBeenCalled()
    },
  )

  it('starts and autorestarts through the same update-before-start scenario without nested locks', async () => {
    await core.settings.saveSettings({ ...core.settings.preferences, updateBeforeStart: true })
    const steam = vi.spyOn(core.steam, 'run').mockResolvedValue(undefined)
    const tail = vi.spyOn(core.logs, 'tail')
    await core.commands.execute('server.start', undefined)
    expect(core.server.state).toMatchObject({ status: 'starting', ready: false })
    expect(tail).toHaveBeenCalledWith(logs(core.root))
    await core.server.inspect()
    await core.server.forceStop()
    core.server.setState({ restartAttempt: 2 })
    await core.commands.execute('server.autorestart', undefined)
    expect(core.server.state.restartAttempt).toBe(2)
    expect(steam).toHaveBeenCalledTimes(2)
    expect(core.lock.busy).toBe(false)
  })

  it('uses the common start scenario for inactive restart and never treats force-kill as a safe restart', async () => {
    await core.settings.saveSettings({ ...core.settings.preferences, updateBeforeStart: true })
    const steam = vi.spyOn(core.steam, 'run').mockResolvedValue(undefined)
    await core.commands.execute('server.restart', undefined)
    await core.server.inspect()
    core.server.markReady(true)
    const terminate = vi.spyOn(driver, 'terminate')
    expect(await core.commands.result('server.restart', undefined)).toMatchObject({
      ok: false,
      error: { code: 'GRACEFUL_UNCONFIRMED' },
    })
    expect(steam).toHaveBeenCalledOnce()
    expect(terminate).not.toHaveBeenCalled()
    expect(core.server.state).toMatchObject({ status: 'running', ready: true })
  })
})
