import * as childProcess from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { WindowsSecretStorage } from '../src/adapters/windows/secret-storage'
import { SettingsService } from '../src/main/settings'
import { defaultServerConfig } from '../src/shared/schemas'
import { temporaryDirectory } from './fixtures/temporary-directory'

vi.mock('node:child_process', async (original) => {
  const actual = await original<typeof childProcess>()

  return { ...actual, spawn: vi.fn(actual.spawn) }
})

describe.skipIf(process.platform !== 'win32')('Windows DPAPI under the current account', () => {
  let temp: string
  let script: string
  let secrets: WindowsSecretStorage

  beforeEach(async () => {
    temp = await temporaryDirectory('gate-dpapi-')
    script = path.join(temp, 'Ресурсы с пробелами', 'secret-storage.ps1')
    await fs.mkdir(path.dirname(script))
    await fs.copyFile(path.resolve('resources/secret-storage.ps1'), script)
    secrets = new WindowsSecretStorage(script)
  })

  afterEach(async () => {
    vi.clearAllMocks()
    await fs.rm(temp, { recursive: true, force: true })
  })

  it('protects and unprotects a fixture using the copied resource and never puts it in spawn arguments', async () => {
    const password = 'Тестовый секрет 42 & Co'
    expect(await secrets.isAvailable()).toBe(true)
    const cipher = await secrets.encrypt(password)
    expect(cipher.equals(Buffer.from(password))).toBe(false)
    expect(await secrets.decrypt(cipher)).toBe(password)
    for (const [, args, options] of vi.mocked(childProcess.spawn).mock.calls) {
      expect(args).toContain(script)
      expect(JSON.stringify(args)).not.toContain(password)
      expect(JSON.stringify(args)).not.toContain(Buffer.from(password).toString('base64'))
      expect(options).toMatchObject({ shell: false, windowsHide: true })
    }
    expect(await fs.readdir(path.dirname(script))).toEqual(['secret-storage.ps1'])
  })

  it('persists a versioned DPAPI envelope and reloads it in another service instance', async () => {
    const root = path.join(temp, 'manager')
    const settings = new SettingsService(root, secrets)
    await settings.load()
    await settings.saveConfig({ ...defaultServerConfig, password: 'fixture-dpapi-password' })
    const text = await fs.readFile(path.join(root, 'settings.json'), 'utf8')
    expect(text).not.toContain('fixture-dpapi-password')
    expect(text).toContain('windows-dpapi-current-user-v1')
    const again = new SettingsService(root, new WindowsSecretStorage(script))
    await again.load()
    expect(again.getConfig(true).password).toBe('fixture-dpapi-password')
  })

  it('returns a generic error for an invalid protected blob and never falls back to plaintext', async () => {
    const input = Buffer.from('invalid protected fixture')
    await expect(secrets.decrypt(input)).rejects.toMatchObject({
      code: 'SECRET_DECRYPT_FAILED',
      message: 'Windows secret storage operation failed.',
    })
  })

  it('fails closed if the required resource cannot be loaded', async () => {
    secrets = new WindowsSecretStorage(path.join(temp, 'missing.ps1'))
    expect(await secrets.isAvailable()).toBe(false)
    await expect(secrets.encrypt('fixture-password')).rejects.toMatchObject({
      code: 'SECRET_UNAVAILABLE',
    })
  })
})
