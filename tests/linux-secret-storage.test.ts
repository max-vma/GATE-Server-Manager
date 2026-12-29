import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { LinuxSecretStorage } from '../src/adapters/linux/secret-storage'
import { LogService } from '../src/main/logging'
import { SettingsService } from '../src/main/settings'
import { temporaryDirectory } from './fixtures/temporary-directory'

describe('Linux secret storage', () => {
  it('creates a private key on first password save and reloads ciphertext', async () => {
    const root = await temporaryDirectory('gate-linux-secret-')
    const password = 'linux-dedicated-secret'

    try {
      const settings = new SettingsService(root, new LinuxSecretStorage(root))

      await settings.load()
      await expect(fs.access(path.join(root, '.gate-secret-key'))).rejects.toBeDefined()
      await settings.saveConfig({ ...settings.getConfig(), password })
      const key = await fs.stat(path.join(root, '.gate-secret-key'))

      expect(key.isFile()).toBe(true)
      if (process.platform === 'linux') {
        expect(key.mode & 0o777).toBe(0o600)
        expect(key.uid).toBe(process.getuid?.())
      }

      const serialized = await fs.readFile(path.join(root, 'settings.json'), 'utf8')
      const stored = JSON.parse(serialized) as { secret: { provider: string } }

      expect(serialized).not.toContain(password)
      expect(stored.secret.provider).toBe('linux-aes-256-gcm-key-file-v1')

      const reloaded = new SettingsService(root, new LinuxSecretStorage(root))

      await reloaded.load()
      expect(reloaded.secretLocked).toBe(false)
      expect(reloaded.getConfig().password).toBe(password)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('keeps a missing-key secret locked and accepts an explicit replacement password', async () => {
    const root = await temporaryDirectory('gate-linux-secret-')

    try {
      const settings = new SettingsService(root, new LinuxSecretStorage(root))

      await settings.load()
      await settings.saveConfig({ ...settings.getConfig(), password: 'old-secret' })
      await fs.unlink(path.join(root, '.gate-secret-key'))

      const reloaded = new SettingsService(root, new LinuxSecretStorage(root))

      await reloaded.load()
      expect(reloaded.secretLocked).toBe(true)
      await reloaded.saveConfig({ ...reloaded.getConfig(), password: 'replacement-secret' })
      expect(reloaded.secretLocked).toBe(false)
      expect(reloaded.getConfig().password).toBe('replacement-secret')
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('rejects altered ciphertext and a malformed key without exposing plaintext', async () => {
    const root = await temporaryDirectory('gate-linux-secret-')

    try {
      const storage = new LinuxSecretStorage(root)
      const ciphertext = await storage.encrypt('do-not-log-this')

      ciphertext[ciphertext.length - 1] ^= 0xff
      await expect(storage.decrypt(ciphertext)).rejects.toMatchObject({ code: 'SECRET_LOCKED' })
      await fs.writeFile(path.join(root, '.gate-secret-key'), Buffer.alloc(8), { mode: 0o600 })
      await expect(storage.decrypt(Buffer.alloc(28))).rejects.toMatchObject({
        code: 'SECRET_UNAVAILABLE',
      })
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('does not open or rewrite a Windows DPAPI envelope', async () => {
    const root = await temporaryDirectory('gate-linux-secret-')

    try {
      const settings = new SettingsService(root, new LinuxSecretStorage(root))

      await settings.load()
      await settings.saveConfig({ ...settings.getConfig(), password: 'opaque-fixture' })
      const file = path.join(root, 'settings.json')
      const stored = JSON.parse(await fs.readFile(file, 'utf8')) as {
        secret: { provider: string; ciphertext: string }
      }

      stored.secret.provider = 'windows-dpapi-current-user-v1'
      await fs.writeFile(file, JSON.stringify(stored))
      const before = await fs.readFile(file, 'utf8')
      const reloaded = new SettingsService(root, new LinuxSecretStorage(root))

      await reloaded.load()
      expect(reloaded.secretLocked).toBe(true)
      expect(await fs.readFile(file, 'utf8')).toBe(before)
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('redacts the decrypted Linux secret from backend logs', () => {
    const password = 'redact-linux-secret'
    const logs = new LogService(() => {})

    logs.secrets = [password]
    logs.add(`launch password=${password}`)

    expect(logs.lines[0].text).not.toContain(password)
    logs.dispose()
  })

  it.skipIf(process.platform !== 'linux')(
    'rejects a key file with group or other permissions',
    async () => {
      const root = await temporaryDirectory('gate-linux-secret-')

      try {
        const storage = new LinuxSecretStorage(root)
        const ciphertext = await storage.encrypt('private')

        await fs.chmod(path.join(root, '.gate-secret-key'), 0o640)

        expect(await storage.isAvailable()).toBe(false)
        await expect(storage.decrypt(ciphertext)).rejects.toMatchObject({
          code: 'SECRET_UNAVAILABLE',
        })
      } finally {
        await fs.rm(root, { recursive: true, force: true })
      }
    },
  )

  it.skipIf(process.platform !== 'linux')('rejects a symlink key file', async () => {
    const root = await temporaryDirectory('gate-linux-secret-')

    try {
      const storage = new LinuxSecretStorage(root)
      const ciphertext = await storage.encrypt('private')
      const keyFile = path.join(root, '.gate-secret-key')
      const target = path.join(root, 'key-target')

      await fs.rename(keyFile, target)
      await fs.symlink(target, keyFile)

      expect(await storage.isAvailable()).toBe(false)
      await expect(storage.decrypt(ciphertext)).rejects.toMatchObject({ code: 'LINK_PATH' })
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})
