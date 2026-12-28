import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { backendConfigurationSchema } from '../src/backend/configuration'
import { initializeBackendSettings } from '../src/backend/initialize-settings'
import { SettingsService } from '../src/main/settings'
import { testSecrets } from './fixtures/storage'
import { temporaryDirectory } from './fixtures/temporary-directory'

let root: string

beforeEach(async () => {
  root = await temporaryDirectory('gate-web-install-')
})
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('operator-selected browser installation directories', () => {
  it('attaches a locally configured empty installation without downloading or requiring an unknown password', async () => {
    const installation = path.join(root, 'empty install')
    const dataDirectory = path.join(root, 'data')
    await fs.mkdir(installation)
    const settings = new SettingsService(dataDirectory, testSecrets)
    await initializeBackendSettings(settings, { dataDirectory, installDirectory: installation }, [])
    expect(settings.data.directory).toBe(installation)
    expect(settings.data.passwordRequired).toBe(false)
    expect(await fs.readdir(installation)).toEqual([])
  })

  it('rejects nonempty unknown installations and manager folders without changing their files', async () => {
    const installation = path.join(root, 'unknown install')
    const dataDirectory = path.join(root, 'data')
    await fs.mkdir(installation)
    await fs.writeFile(path.join(installation, 'valuable.txt'), 'preserve')
    const settings = new SettingsService(dataDirectory, testSecrets)
    await expect(
      initializeBackendSettings(settings, { dataDirectory, installDirectory: installation }, []),
    ).rejects.toMatchObject({ code: 'INSTALL_DIRECTORY_NOT_EMPTY' })
    await expect(
      initializeBackendSettings(settings, { dataDirectory, installDirectory: dataDirectory }, []),
    ).rejects.toMatchObject({ code: 'UNSAFE_DIRECTORY' })
    expect(await fs.readFile(path.join(installation, 'valuable.txt'), 'utf8')).toBe('preserve')
    expect(
      backendConfigurationSchema.safeParse({
        dataDirectory,
        installDirectory: installation,
        serverDirectory: installation,
      }).success,
    ).toBe(false)
  })
})
