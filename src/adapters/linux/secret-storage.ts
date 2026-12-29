import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { rejectLinks } from '../../main/infra/filesystem'
import type { SecretStorage } from '../../main/settings'
import { AppError, invariant } from '../../main/utils/errors'

const KEY_BYTES = 32
const NONCE_BYTES = 12
const TAG_BYTES = 16
const KEY_MODE = 0o600

export class LinuxSecretStorage implements SecretStorage {
  readonly id = 'linux-aes-256-gcm-key-file-v1'

  private keyFile: string

  constructor(private dataDirectory: string) {
    this.keyFile = path.join(dataDirectory, '.gate-secret-key')
  }

  async isAvailable(): Promise<boolean> {
    try {
      await rejectLinks(this.dataDirectory)
      await fs.access(this.dataDirectory)
      await this.readKeyIfPresent()

      return true
    } catch {
      return false
    }
  }

  async encrypt(value: string): Promise<Buffer> {
    const key = await this.getOrCreateKey()
    const nonce = randomBytes(NONCE_BYTES)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    const ciphertext = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])

    return Buffer.concat([nonce, cipher.getAuthTag(), ciphertext])
  }

  async decrypt(value: Buffer): Promise<string> {
    invariant(value.length >= NONCE_BYTES + TAG_BYTES, 'SECRET_LOCKED', 'Stored secret is invalid.')
    const key = await this.readKeyIfPresent()

    invariant(key, 'SECRET_LOCKED', 'Linux secret key is missing.')
    const nonce = value.subarray(0, NONCE_BYTES)
    const tag = value.subarray(NONCE_BYTES, NONCE_BYTES + TAG_BYTES)
    const ciphertext = value.subarray(NONCE_BYTES + TAG_BYTES)

    try {
      const decipher = createDecipheriv('aes-256-gcm', key, nonce)

      decipher.setAuthTag(tag)

      return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8')
    } catch {
      throw new AppError('SECRET_LOCKED', 'Stored secret cannot be decrypted.')
    }
  }

  private async getOrCreateKey(): Promise<Buffer> {
    const existing = await this.readKeyIfPresent()

    if (existing) return existing
    await rejectLinks(this.dataDirectory)

    const temporary = `${this.keyFile}.${randomBytes(12).toString('hex')}.tmp`
    const key = randomBytes(KEY_BYTES)
    let handle: fs.FileHandle | undefined

    try {
      handle = await fs.open(temporary, 'wx', KEY_MODE)
      await handle.writeFile(key)
      await handle.chmod(KEY_MODE)
      await handle.sync()
      await handle.close()
      handle = undefined

      try {
        await fs.link(temporary, this.keyFile)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
      }
    } finally {
      await handle?.close()
      await fs.rm(temporary, { force: true })
    }

    const created = await this.readKeyIfPresent()

    invariant(created, 'SECRET_UNAVAILABLE', 'Linux secret key could not be created.')

    return created
  }

  private async readKeyIfPresent(): Promise<Buffer | undefined> {
    await rejectLinks(this.keyFile)

    let stat: Awaited<ReturnType<typeof fs.lstat>>

    try {
      stat = await fs.lstat(this.keyFile)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
      throw error
    }

    invariant(stat.isFile(), 'SECRET_UNAVAILABLE', 'Linux secret key is not a regular file.')

    if (process.platform === 'linux') {
      const uid = process.getuid?.()

      invariant(uid !== undefined, 'SECRET_UNAVAILABLE', 'Linux user identity is unavailable.')
      invariant(stat.uid === uid, 'SECRET_UNAVAILABLE', 'Linux secret key has an unexpected owner.')
      invariant(
        (stat.mode & 0o777) === KEY_MODE,
        'SECRET_UNAVAILABLE',
        'Linux secret key permissions are not 0600.',
      )
    }

    const key = await fs.readFile(this.keyFile)

    invariant(key.length === KEY_BYTES, 'SECRET_UNAVAILABLE', 'Linux secret key is invalid.')

    return key
  }
}
