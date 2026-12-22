import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { buildLaunchArgs, executable } from '../src/main/abiotic'
import { LogService } from '../src/main/logging'
import { WindowsProcessDriver } from '../src/main/process-driver'
import { ServerProcessService } from '../src/main/server'
import { SettingsService } from '../src/main/settings'
import { defaultServerConfig } from '../src/shared/server/config'

vi.mock('electron-log/main', () => ({ default: { info: vi.fn() } }))

describe.skipIf(process.platform !== 'win32')('Windows process resource', () => {
  let temp: string
  let logs: LogService
  let server: ServerProcessService
  let driver: WindowsProcessDriver

  beforeEach(async () => {
    temp = await fs.mkdtemp(path.join(os.tmpdir(), 'gate-windows-process-'))
    const root = path.join(temp, 'Сервер с пробелами')
    const settings = new SettingsService(path.join(temp, 'prefs'), {
      isAvailable: async () => false,
      encrypt: async () => {
        throw new Error('unavailable')
      },
      decrypt: async () => '',
    })
    await settings.commit({ ...settings.data, directory: root })
    await fs.mkdir(path.dirname(executable(root)), { recursive: true })
    await fs.writeFile(executable(root), 'fixture: never executed')
    logs = new LogService(() => {})
    driver = new WindowsProcessDriver(path.resolve('resources/process.ps1'))
    server = new ServerProcessService(settings, driver, logs, () => {})
  })

  afterEach(async () => {
    server.dispose()
    logs.dispose()
    await fs.rm(temp, { recursive: true, force: true })
  })

  it('initializes an installed fixture through real PowerShell inspect', async () => {
    await server.initialize()
    expect(server.state.status).toBe('stopped')
    expect(server.identity).toBeUndefined()
  }, 20000)

  it('refuses termination when the executable does not match the live test process', async () => {
    await expect(
      driver.terminate({
        pid: process.pid,
        executable: executable(temp),
        created: '2000-01-01T00:00:00.0000000Z',
        cpuSeconds: 0,
        memory: 0,
      }),
    ).rejects.toThrow('Process identity mismatch')
  }, 25000)

  it('rejects unsupported stop without entering stopping state', async () => {
    server.setState({ status: 'running', ready: true })
    const before = { ...server.state }
    const terminate = vi.spyOn(driver, 'terminate')
    await expect(server.stop()).rejects.toMatchObject({ code: 'GRACEFUL_UNCONFIRMED' })
    await expect(server.restart()).rejects.toMatchObject({ code: 'GRACEFUL_UNCONFIRMED' })
    expect(server.state).toEqual(before)
    expect(terminate).not.toHaveBeenCalled()
  })
})

it('uses background launch arguments in the application adapter and redacts passwords', () => {
  const config = { ...defaultServerConfig, password: 'private123' }
  expect(buildLaunchArgs(config)).toContain('-log')
  expect(buildLaunchArgs(config)).not.toContain('-newconsole')
  expect(buildLaunchArgs(config, true).join(' ')).not.toContain(config.password)
})
