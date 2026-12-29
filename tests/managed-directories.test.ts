import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { backendConfigurationSchema, readBackendConfiguration } from '../src/backend/configuration'
import { initializeBackendSettings } from '../src/backend/initialize-settings'
import { steamDirectory, validateManagerBase } from '../src/backend/managed-directories'
import { executable } from '../src/main/abiotic'
import { atomicWrite, exists } from '../src/main/infra/filesystem'
import {
  inspectInstallationTarget,
  prepareInstallationTarget,
} from '../src/main/installation-target'
import { SettingsService } from '../src/main/settings'
import { testSecrets } from './fixtures/storage'
import { temporaryDirectory } from './fixtures/temporary-directory'

let root: string
let base: string
let dataDirectory: string

beforeEach(async () => {
  root = await temporaryDirectory('gate-managed-')
  base = path.join(root, 'Менеджер с пробелами')
  dataDirectory = path.join(base, 'data')
  await fs.mkdir(base)
})

afterEach(async () => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

function initialize(settings = new SettingsService(dataDirectory, testSecrets)) {
  return initializeBackendSettings(settings, { dataDirectory }, [base], base).then(() => settings)
}

describe('automatic backend-owned portable directories', () => {
  it('allows LAN binding without a fixed public origin', () => {
    expect(
      backendConfigurationSchema.safeParse({
        dataDirectory,
        http: { host: '0.0.0.0' },
      }).success,
    ).toBe(true)
    expect(
      backendConfigurationSchema.safeParse({
        dataDirectory,
        http: {
          host: '0.0.0.0' as const,
          publicOrigin: 'http://192.168.1.20:3210',
        },
      }).success,
    ).toBe(false)
  })

  it('applies validated HTTP runtime environment overrides', async () => {
    const configFile = path.join(base, 'backend.json')

    await atomicWrite(configFile, JSON.stringify({ dataDirectory }))
    vi.stubEnv('GATE_HTTP_HOST', '0.0.0.0')
    vi.stubEnv('GATE_HTTP_PORT', '3210')

    await expect(readBackendConfiguration(['--config', configFile])).resolves.toMatchObject({
      http: {
        host: '0.0.0.0',
        port: 3210,
      },
    })
  })

  it('honors an existing local backend.json when started without arguments', async () => {
    const external = path.join(root, 'external data')
    await atomicWrite(path.join(base, 'backend.json'), JSON.stringify({ dataDirectory: external }))
    expect(await readBackendConfiguration([], base)).toEqual({ dataDirectory: external })
  })

  it('prepares sibling defaults independently of cwd, without SteamCMD or game files', async () => {
    expect(await readBackendConfiguration([], base)).toEqual({ dataDirectory })
    const settings = await initialize()
    expect(settings.data.directory).toBe(path.join(base, 'server'))
    expect(settings.backupRoot).toBe(path.join(base, 'backups'))
    expect(settings.secretLocked).toBe(false)
    expect(await fs.readdir(path.join(base, 'server'))).toEqual([])
    expect(await fs.readdir(path.join(base, 'backups'))).toEqual([])
    expect(await exists(path.join(base, 'steamcmd'))).toBe(false)
    const before = await fs.readFile(path.join(dataDirectory, 'settings.json'), 'utf8')
    await initialize()
    expect(await fs.readFile(path.join(dataDirectory, 'settings.json'), 'utf8')).toBe(before)
    expect(await steamDirectory(base, dataDirectory)).toBe(path.join(base, 'steamcmd'))
  })

  it('keeps explicit and stored paths, legacy backup fallback, secrets and SteamCMD', async () => {
    const directory = path.join(root, 'Existing server')
    await atomicWrite(executable(directory), 'existing fixture')
    const settings = new SettingsService(dataDirectory, testSecrets)
    await settings.load()
    await settings.commit({ ...settings.data, directory })
    await settings.saveConfig({ ...settings.getConfig(), password: 'retained-secret' })
    await fs.mkdir(path.join(dataDirectory, 'steamcmd'))
    const before = await fs.readFile(path.join(dataDirectory, 'settings.json'), 'utf8')
    const loaded = await initialize()
    expect(loaded.data.directory).toBe(directory)
    expect(loaded.backupRoot).toBe(path.join(dataDirectory, 'backups'))
    expect(loaded.getConfig().password).toBe('retained-secret')
    expect(await fs.readFile(path.join(dataDirectory, 'settings.json'), 'utf8')).toBe(before)
    expect(await steamDirectory(base, dataDirectory)).toBe(path.join(dataDirectory, 'steamcmd'))
    expect(await exists(path.join(base, 'server'))).toBe(false)
    expect(await exists(path.join(base, 'backups'))).toBe(false)
  })

  it('keeps automatic installation beside the manager even with an external data directory', async () => {
    const external = path.join(root, 'custom', 'state')
    const settings = new SettingsService(external, testSecrets)
    await initializeBackendSettings(settings, { dataDirectory: external }, [base], base)
    expect(settings.data.directory).toBe(path.join(base, 'server'))
    expect(settings.backupRoot).toBe(path.join(base, 'backups'))
  })

  it('refuses unknown files without overwriting them or publishing default settings', async () => {
    const file = path.join(base, 'server', 'valuable.txt')
    await atomicWrite(file, 'untouched')
    await expect(initialize()).rejects.toMatchObject({ code: 'INSTALL_DIRECTORY_NOT_EMPTY' })
    expect(await fs.readFile(file, 'utf8')).toBe('untouched')
    expect(await exists(path.join(dataDirectory, 'settings.json'))).toBe(false)
  })

  it('claims empty targets only on explicit installation and permits incomplete retries', async () => {
    const settings = await initialize()
    const directory = settings.data.directory!
    await prepareInstallationTarget(directory)
    await atomicWrite(path.join(directory, 'partial-download.bin'), 'partial fixture')
    await inspectInstallationTarget(directory)
    await initialize()
    await prepareInstallationTarget(directory)
    expect(await fs.readFile(path.join(directory, 'partial-download.bin'), 'utf8')).toBe(
      'partial fixture',
    )
    await fs.writeFile(path.join(directory, '.gate-installation.json'), 'unknown marker')
    await expect(prepareInstallationTarget(directory)).rejects.toMatchObject({
      code: 'INSTALL_DIRECTORY_NOT_EMPTY',
    })
  })

  it('requires re-entering the unknown game password when an automatic path already contains a server', async () => {
    await atomicWrite(executable(path.join(base, 'server')), 'existing fixture')
    const settings = await initialize()
    expect(settings.data.passwordRequired).toBe(true)
    expect(settings.secretLocked).toBe(true)
    expect(await fs.readFile(executable(path.join(base, 'server')), 'utf8')).toBe(
      'existing fixture',
    )
  })

  it('rejects links in automatic directories without changing the destination', async () => {
    const destination = path.join(root, 'outside')
    await fs.mkdir(destination)
    await fs.symlink(destination, path.join(base, 'server'), 'junction')
    await expect(initialize()).rejects.toMatchObject({ code: 'LINK_PATH' })
    expect(await fs.readdir(destination)).toEqual([])
  })

  it('does not exempt a system/protected ancestor or arbitrary manager subfolders', async () => {
    expect(() => validateManagerBase(base, [base])).toThrow()
    expect(() => validateManagerBase(path.parse(base).root, [])).toThrow()
    const settings = new SettingsService(dataDirectory, testSecrets)
    await expect(
      initializeBackendSettings(settings, { dataDirectory }, [root, base], base),
    ).rejects.toMatchObject({ code: 'UNSAFE_DIRECTORY' })
    const directory = path.join(base, 'out')
    await fs.mkdir(directory)
    await expect(
      initializeBackendSettings(
        settings,
        { dataDirectory, installDirectory: directory },
        [base],
        base,
      ),
    ).rejects.toMatchObject({ code: 'UNSAFE_DIRECTORY' })
  })

  it('does not exempt manager data that equals the manager base', async () => {
    const settings = new SettingsService(base, testSecrets)
    await expect(
      initializeBackendSettings(settings, { dataDirectory: base }, [base], base),
    ).rejects.toMatchObject({ code: 'UNSAFE_DIRECTORY' })
    expect(await exists(path.join(base, 'server'))).toBe(false)
  })

  it('reports write failure without publishing settings or silently selecting another path', async () => {
    vi.spyOn(fs, 'writeFile').mockRejectedValue(
      Object.assign(new Error('fixture denial'), { code: 'EACCES' }),
    )
    await expect(initialize()).rejects.toMatchObject({ code: 'NOT_WRITABLE' })
    expect(await exists(path.join(dataDirectory, 'settings.json'))).toBe(false)
  })

  it('rejects installation/backup overlap and links introduced after startup', async () => {
    const directory = path.join(root, 'installation')
    const settings = new SettingsService(dataDirectory, testSecrets)
    await fs.mkdir(directory)
    await expect(
      initializeBackendSettings(
        settings,
        {
          dataDirectory,
          installDirectory: directory,
          backupDirectory: directory,
        },
        [base],
        base,
      ),
    ).rejects.toMatchObject({ code: 'NESTED_BACKUPS' })
    await initialize()
    await fs.rmdir(path.join(base, 'server'))
    await fs.symlink(directory, path.join(base, 'server'), 'junction')
    await expect(prepareInstallationTarget(path.join(base, 'server'))).rejects.toMatchObject({
      code: 'LINK_PATH',
    })
    expect(await fs.readdir(directory)).toEqual([])
  })
})
