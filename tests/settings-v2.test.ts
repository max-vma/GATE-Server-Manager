import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { migrateSettings, SettingsService } from '../src/main/settings'
import { defaultServerConfig } from '../src/shared/schemas'
import { testSecrets } from './fixtures/storage'
import { temporaryDirectory } from './fixtures/temporary-directory'

let temp: string

beforeEach(async () => {
  temp = await temporaryDirectory('gate-settings-v2-')
})
afterEach(async () => {
  await fs.rm(temp, { recursive: true, force: true })
})

describe('versioned settings and provider identity', () => {
  it('separates persisted backend/UI preferences while retaining the desktop API shape', async () => {
    const settings = new SettingsService(temp, testSecrets)
    await settings.saveSettings({
      ...settings.preferences,
      language: 'en',
      closeToTray: false,
      backupRetention: 10,
    })
    const stored = JSON.parse(
      await fs.readFile(path.join(temp, 'settings.json'), 'utf8'),
    ) as Record<string, unknown>
    expect(stored.schemaVersion).toBe(2)
    expect(stored.ui).toMatchObject({ language: 'en', closeToTray: false })
    expect(stored.backend).toMatchObject({ backupRetention: 10 })
    expect(stored.backend).not.toHaveProperty('language')
    expect(stored).not.toHaveProperty('settings')
    const again = new SettingsService(temp, testSecrets)
    await again.load()
    expect(again.preferences).toMatchObject({
      language: 'en',
      closeToTray: false,
      backupRetention: 10,
    })
  })

  it('does not attempt to decrypt Electron ciphertext with a different provider', async () => {
    const encryptedPassword = Buffer.from('synthetic legacy ciphertext').toString('base64')
    await fs.writeFile(
      path.join(temp, 'settings.json'),
      JSON.stringify({ schemaVersion: 1, settings: {}, config: {}, encryptedPassword }),
    )
    const decrypt = vi.fn((value: Buffer) => testSecrets.decrypt(value))
    const settings = new SettingsService(temp, {
      ...testSecrets,
      id: 'new-fixture-provider',
      decrypt,
    })
    await settings.load()
    expect(decrypt).not.toHaveBeenCalled()
    expect(settings.secretLocked).toBe(true)
    expect(() => settings.getConfig(true)).toThrow('Enter a new password')
    await expect(settings.saveConfig(defaultServerConfig)).rejects.toMatchObject({
      code: 'SECRET_LOCKED',
    })
    await settings.saveConfig({ ...defaultServerConfig, password: 'new-fixture-password' })
    expect(settings.data.secret?.provider).toBe('new-fixture-provider')
    expect(settings.getConfig(true).password).toBe('new-fixture-password')
    expect(await fs.readFile(path.join(temp, 'settings.json'), 'utf8')).not.toContain(
      'new-fixture-password',
    )
  })

  it('never carries legacy plaintext passwords into the current document', () => {
    const migrated = migrateSettings({
      schemaVersion: 0,
      settings: {},
      config: { password: 'legacy-plaintext-fixture' },
    })
    expect(migrated.config.password).toBe('')
    expect(migrated.secret).toBeNull()
    expect(migrated.passwordRequired).toBe(true)
    expect(JSON.stringify(migrated)).not.toContain('legacy-plaintext-fixture')
  })

  it('fails closed on failed or empty decryption even when the provider matches', async () => {
    const settings = new SettingsService(temp, testSecrets)
    await settings.saveConfig({ ...defaultServerConfig, password: 'fixture-password' })
    for (const decrypt of [
      async () => '',
      async () => {
        throw new Error('fixture decrypt failure')
      },
    ]) {
      const again = new SettingsService(temp, { ...testSecrets, decrypt })
      await again.load()
      expect(again.secretLocked).toBe(true)
      expect(() => again.getConfig(true)).toThrow('Stored password')
    }
  })

  it('rejects future versions without quarantining, backing up, or overwriting them', async () => {
    const file = path.join(temp, 'settings.json')
    const original = JSON.stringify({ schemaVersion: 999, futureData: 'preserve' })
    await fs.writeFile(file, original)
    const settings = new SettingsService(temp, testSecrets)
    await expect(settings.load()).rejects.toMatchObject({ code: 'SETTINGS_VERSION' })
    await expect(settings.saveConfig(defaultServerConfig)).rejects.toMatchObject({
      code: 'SETTINGS_VERSION',
    })
    expect(await fs.readFile(file, 'utf8')).toBe(original)
    expect(await fs.readdir(temp)).toEqual(['settings.json'])
  })
})

describe('settings transactions and recovery', () => {
  it('rejects external edits before changing the main file or backup', async () => {
    const settings = new SettingsService(temp, testSecrets)
    await settings.saveConfig({ ...defaultServerConfig, name: 'first' })
    await settings.saveConfig({ ...defaultServerConfig, name: 'second' })
    const backup = await fs.readFile(path.join(temp, 'settings.json.bak'), 'utf8')
    const externallyEdited = JSON.stringify({
      ...settings.data,
      config: { ...settings.data.config, name: 'external' },
    })
    await fs.writeFile(path.join(temp, 'settings.json'), externallyEdited)
    await expect(settings.saveSettings(settings.preferences)).rejects.toMatchObject({
      code: 'EXTERNAL_CHANGE',
    })
    expect(await fs.readFile(path.join(temp, 'settings.json'), 'utf8')).toBe(externallyEdited)
    expect(await fs.readFile(path.join(temp, 'settings.json.bak'), 'utf8')).toBe(backup)
  })

  it('keeps the last valid backup when repairing a corrupted main file', async () => {
    const settings = new SettingsService(temp, testSecrets)
    await settings.saveConfig({ ...defaultServerConfig, name: 'first' })
    await settings.saveConfig({ ...defaultServerConfig, name: 'second' })
    const backup = await fs.readFile(path.join(temp, 'settings.json.bak'), 'utf8')
    await fs.writeFile(path.join(temp, 'settings.json'), '{broken')
    const recovered = new SettingsService(temp, testSecrets)
    await recovered.load()
    expect(recovered.data.config.name).toBe('first')
    expect(recovered.secretLocked).toBe(true)
    await recovered.saveConfig({ ...recovered.getConfig(), password: 'replacement-fixture' })
    expect(await fs.readFile(path.join(temp, 'settings.json.bak'), 'utf8')).toBe(backup)
    expect((await fs.readdir(temp)).some((name) => name.includes('.corrupt-'))).toBe(true)
  })

  it('recovers a missing primary file from backup without treating an empty password as confirmed', async () => {
    const settings = new SettingsService(temp, testSecrets)
    await settings.saveConfig(defaultServerConfig)
    await settings.saveConfig({ ...defaultServerConfig, name: 'second' })
    await fs.unlink(path.join(temp, 'settings.json'))
    const recovered = new SettingsService(temp, testSecrets)
    await recovered.load()
    expect(recovered.recovered).toBe(true)
    expect(recovered.secretLocked).toBe(true)
    await recovered.saveConfig({ ...defaultServerConfig, password: 'restored-fixture' })
    expect(recovered.getConfig(true).password).toBe('restored-fixture')
  })

  it('blocks writes when no valid recovery document exists', async () => {
    const file = path.join(temp, 'settings.json')
    await fs.writeFile(file, '{bad')
    const settings = new SettingsService(temp, testSecrets)
    await settings.load()
    expect(settings.secretLocked).toBe(true)
    await expect(
      settings.saveConfig({ ...defaultServerConfig, password: 'new-fixture' }),
    ).rejects.toMatchObject({ code: 'SETTINGS_CORRUPT' })
    expect(await fs.readFile(file, 'utf8')).toBe('{bad')
  })

  it('does not retain a previously decrypted password after a reload loses its document', async () => {
    const settings = new SettingsService(temp, testSecrets)
    await settings.saveConfig({ ...defaultServerConfig, password: 'fixture-password' })
    await fs.unlink(path.join(temp, 'settings.json'))
    await settings.load()
    expect(settings.getConfig().password).toBe('')
    expect(settings.secretLocked).toBe(true)
  })
})
