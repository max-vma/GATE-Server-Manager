import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { backendConfigurationSchema } from '../src/backend/configuration'
import { initializeBackendSettings } from '../src/backend/initialize-settings'
import { executable } from '../src/main/abiotic'
import { acquireDataDirectory } from '../src/main/data-directory-lock'
import { atomicWrite, exists } from '../src/main/infra/filesystem'
import { SettingsService } from '../src/main/settings'
import { copySettings } from '../src/main/settings/migration'
import { archiveFixture } from './fixtures/archive'
import { testSecrets } from './fixtures/storage'
import { temporaryDirectory } from './fixtures/temporary-directory'

describe.skipIf(process.platform !== 'win32')(
  'copy-only manager migration and local attachments',
  () => {
    let temp: string
    let source: string
    let target: string
    let game: string
    let legacy: Record<string, unknown>

    beforeEach(async () => {
      temp = await temporaryDirectory('gate-migration-')
      source = path.join(temp, 'Electron данные')
      target = path.join(temp, 'Новый backend')
      game = path.join(temp, 'Сервер с пробелами')
      await fs.mkdir(source)
      await fs.mkdir(target)
      await atomicWrite(executable(game), 'synthetic executable: never executed')
      legacy = {
        schemaVersion: 1,
        settings: {
          language: 'en',
          autoRestart: true,
          backupEnabled: true,
          startServerOnLaunch: true,
          launchAtLogin: true,
        },
        config: { name: 'Migrated fixture', world: 'Мой мир' },
        directory: game,
        backupDirectory: path.join(source, 'backups'),
        encryptedPassword: Buffer.from('synthetic safeStorage blob').toString('base64'),
        passwordSet: true,
      }
      await atomicWrite(path.join(source, 'settings.json'), JSON.stringify(legacy))
      await atomicWrite(path.join(source, 'process.json'), '{"pid":12345}')
      await atomicWrite(
        path.join(source, 'backups', 'fixture.zip'),
        archiveFixture('World.sav', 'synthetic save'),
      )
    })

    afterEach(async () => {
      vi.restoreAllMocks()
      await fs.rm(temp, { recursive: true, force: true })
    })

    it('copies only validated settings, preserves source bytes and requires password re-entry', async () => {
      const original = await fs.readFile(path.join(source, 'settings.json'))
      const archive = await fs.readFile(path.join(source, 'backups', 'fixture.zip'))
      expect(await copySettings(source, target)).toBe(true)
      expect(await fs.readFile(path.join(source, 'settings.json'))).toEqual(original)
      expect(await fs.readFile(path.join(source, 'backups', 'fixture.zip'))).toEqual(archive)
      expect(await fs.readFile(path.join(source, 'process.json'), 'utf8')).toBe('{"pid":12345}')
      expect(await fs.readdir(target)).toEqual(['settings.json'])
      const settings = new SettingsService(target, testSecrets)
      await settings.load()
      expect(settings.data.schemaVersion).toBe(2)
      expect(settings.data.config).toMatchObject({
        name: 'Migrated fixture',
        world: 'Мой мир',
        password: '',
      })
      expect(settings.data.secret).toBeNull()
      expect(settings.data.passwordRequired).toBe(true)
      expect(settings.preferences).toMatchObject({
        language: 'en',
        autoRestart: false,
        backupEnabled: false,
        startServerOnLaunch: false,
        launchAtLogin: false,
      })
      expect(settings.data.backupDirectory).toBeNull()
      expect(settings.secretLocked).toBe(true)
      expect(() => settings.getConfig(true)).toThrow('Enter a new password')
      const text = await fs.readFile(path.join(target, 'settings.json'), 'utf8')
      expect(text).not.toContain(String(legacy.encryptedPassword))
      expect(text).not.toContain('passwordSet')
    })

    it('does not reset a completed migration or a newly entered password on restart', async () => {
      await copySettings(source, target)
      const settings = new SettingsService(target, testSecrets)
      await settings.load()
      await settings.saveConfig({ ...settings.getConfig(), password: 'confirmed-fixture-password' })
      const before = await fs.readFile(path.join(target, 'settings.json'), 'utf8')
      await fs.writeFile(path.join(source, 'settings.json'), '{changed later')
      expect(await copySettings(source, target)).toBe(false)
      expect(await fs.readFile(path.join(target, 'settings.json'), 'utf8')).toBe(before)
    })

    it('refuses an existing unrelated destination and overlapping data directories', async () => {
      const settings = new SettingsService(target, testSecrets)
      await settings.saveConfig(settings.getConfig())
      const before = await fs.readFile(path.join(target, 'settings.json'), 'utf8')
      await expect(copySettings(source, target)).rejects.toMatchObject({
        code: 'MIGRATION_DESTINATION_EXISTS',
      })
      expect(await fs.readFile(path.join(target, 'settings.json'), 'utf8')).toBe(before)
      await expect(copySettings(source, source)).rejects.toMatchObject({
        code: 'MIGRATION_OVERLAP',
      })
      await expect(copySettings(source, path.join(source, 'nested'))).rejects.toMatchObject({
        code: 'MIGRATION_OVERLAP',
      })
    })

    it('will not copy settings while another host owns the source directory', async () => {
      const lease = await acquireDataDirectory(source)
      try {
        await expect(copySettings(source, target)).rejects.toMatchObject({
          code: 'DATA_DIRECTORY_BUSY',
        })
        expect(await fs.readdir(target)).toEqual([])
      } finally {
        await lease.release()
      }
    })

    it.each(['settings.json.bak', 'process.json'])(
      'does not replace a manager that has only %s left',
      async (name) => {
        const file = path.join(target, name)
        await fs.writeFile(file, 'existing recovery fixture')
        await expect(copySettings(source, target)).rejects.toMatchObject({
          code: 'MIGRATION_DESTINATION_EXISTS',
        })
        expect(await fs.readdir(target)).toEqual([name])
        expect(await fs.readFile(file, 'utf8')).toBe('existing recovery fixture')
      },
    )

    it.each(['{broken', '{"schemaVersion":999}'])(
      'does not publish an invalid or future source: %s',
      async (text) => {
        await fs.writeFile(path.join(source, 'settings.json'), text)
        await expect(copySettings(source, target)).rejects.toBeDefined()
        expect(await fs.readFile(path.join(source, 'settings.json'), 'utf8')).toBe(text)
        expect(await fs.readdir(target)).toEqual([])
      },
    )

    it('rolls back only its own copy if source settings change during publication', async () => {
      const link = fs.link.bind(fs)
      vi.spyOn(fs, 'link').mockImplementation(async (existing, destination) => {
        await fs.writeFile(
          path.join(source, 'settings.json'),
          JSON.stringify({ ...legacy, updatedAt: 'externally edited' }),
        )
        await link(existing, destination)
      })
      await expect(copySettings(source, target)).rejects.toMatchObject({ code: 'EXTERNAL_CHANGE' })
      expect(await fs.readdir(target)).toEqual([])
      expect(await fs.readFile(path.join(source, 'settings.json'), 'utf8')).toContain(
        'externally edited',
      )
    })

    it('never overwrites a file that appears at the destination during publication', async () => {
      const link = fs.link.bind(fs)
      vi.spyOn(fs, 'link').mockImplementation(async (existing, destination) => {
        await fs.writeFile(destination, 'external destination')
        await link(existing, destination)
      })
      await expect(copySettings(source, target)).rejects.toMatchObject({ code: 'EEXIST' })
      expect(await fs.readFile(path.join(target, 'settings.json'), 'utf8')).toBe(
        'external destination',
      )
      expect(await fs.readdir(target)).toEqual(['settings.json'])
    })

    it('does not remove a published destination that an external editor replaced during rollback', async () => {
      const link = fs.link.bind(fs)
      vi.spyOn(fs, 'link').mockImplementation(async (existing, destination) => {
        await link(existing, destination)
        await fs.unlink(destination)
        await fs.writeFile(destination, 'external replacement')
        await fs.writeFile(path.join(source, 'settings.json'), '{externally changed')
      })
      await expect(copySettings(source, target)).rejects.toMatchObject({ code: 'EXTERNAL_CHANGE' })
      expect(await fs.readFile(path.join(target, 'settings.json'), 'utf8')).toBe(
        'external replacement',
      )
    })

    it('attaches explicit local installation/backup paths without modifying their contents', async () => {
      const backups = path.join(temp, 'Existing backups')
      await fs.mkdir(backups)
      const archive = archiveFixture('World.sav', 'fixture')
      await fs.writeFile(path.join(backups, 'fixture.zip'), archive)
      const settings = new SettingsService(target, testSecrets)
      const config = backendConfigurationSchema.parse({
        dataDirectory: target,
        migrateFrom: source,
        serverDirectory: game,
        backupDirectory: backups,
      })
      await initializeBackendSettings(settings, config, [])
      expect(settings.data.directory).toBe(game)
      expect(settings.backupRoot).toBe(backups)
      expect(settings.secretLocked).toBe(true)
      expect(await fs.readFile(path.join(backups, 'fixture.zip'))).toEqual(archive)
      expect(await fs.readFile(executable(game), 'utf8')).toBe(
        'synthetic executable: never executed',
      )
      const stored = await fs.readFile(path.join(target, 'settings.json'), 'utf8')
      await initializeBackendSettings(settings, config, [])
      expect(await fs.readFile(path.join(target, 'settings.json'), 'utf8')).toBe(stored)
    })

    it.each([0, 1])(
      'does not upgrade legacy v%s settings in place in the Node host',
      async (schemaVersion) => {
        const original = JSON.stringify({ ...legacy, schemaVersion })
        await fs.writeFile(path.join(target, 'settings.json'), original)
        const settings = new SettingsService(target, testSecrets)
        await expect(
          initializeBackendSettings(settings, { dataDirectory: target }, []),
        ).rejects.toMatchObject({ code: 'MIGRATION_REQUIRED' })
        expect(await fs.readFile(path.join(target, 'settings.json'), 'utf8')).toBe(original)
        expect(await fs.readdir(target)).toEqual(['settings.json'])
      },
    )

    it('does not recover a legacy backup in place when the primary is missing or invalid v2', async () => {
      const original = JSON.stringify(legacy)
      await fs.writeFile(path.join(target, 'settings.json.bak'), original)
      const settings = new SettingsService(target, testSecrets)
      await expect(
        initializeBackendSettings(settings, { dataDirectory: target }, []),
      ).rejects.toMatchObject({ code: 'MIGRATION_REQUIRED' })
      expect(await fs.readdir(target)).toEqual(['settings.json.bak'])
      expect(await fs.readFile(path.join(target, 'settings.json.bak'), 'utf8')).toBe(original)
      const invalidPrimary = '{"schemaVersion":2,"backend":null}'
      await fs.writeFile(path.join(target, 'settings.json'), invalidPrimary)
      await expect(
        initializeBackendSettings(settings, { dataDirectory: target }, []),
      ).rejects.toMatchObject({ code: 'MIGRATION_REQUIRED' })
      expect(await fs.readFile(path.join(target, 'settings.json'), 'utf8')).toBe(invalidPrimary)
      expect(await fs.readFile(path.join(target, 'settings.json.bak'), 'utf8')).toBe(original)
    })

    it('rejects nested backups, protected paths, links and a missing installation before writing settings', async () => {
      const settings = new SettingsService(target, testSecrets)
      await expect(
        initializeBackendSettings(
          settings,
          { dataDirectory: target, serverDirectory: game, backupDirectory: game },
          [],
        ),
      ).rejects.toMatchObject({ code: 'NESTED_BACKUPS' })
      await expect(
        initializeBackendSettings(settings, { dataDirectory: target, backupDirectory: target }, []),
      ).rejects.toMatchObject({ code: 'UNSAFE_DIRECTORY' })
      await expect(
        initializeBackendSettings(settings, { dataDirectory: target, serverDirectory: source }, []),
      ).rejects.toMatchObject({ code: 'EXE_MISSING' })
      const linked = path.join(temp, 'linked game')
      await fs.symlink(game, linked, 'junction')
      await expect(
        initializeBackendSettings(settings, { dataDirectory: target, serverDirectory: linked }, []),
      ).rejects.toMatchObject({ code: 'LINK_PATH' })
      expect(await exists(path.join(target, 'settings.json'))).toBe(false)
    })
  },
)
