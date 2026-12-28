import path from 'node:path'

import { type ServerConfig, serverConfigSchema } from '../../shared/server'
import type { Settings } from '../../shared/settings'
import type { WebInput } from '../../shared/web-contracts'
import { AppError } from '../utils/errors'
import { SettingsRepository } from './repository'
import { defaultStoredData, splitSettings, storageSchema, type StoredData } from './schema'

export type { StoredData } from './schema'
export { migrateSettings } from './schema'

export interface SecretStorage {
  readonly id: string
  isAvailable(): Promise<boolean>
  encrypt(value: string): Promise<Buffer>
  decrypt(value: Buffer): Promise<string>
}

export class SettingsService {
  data: StoredData = defaultStoredData()

  private available = false

  private password = ''

  private secretError = false

  private repository: SettingsRepository

  constructor(
    public root: string,
    private secrets: SecretStorage,
  ) {
    this.repository = new SettingsRepository(root)
  }

  get recovered(): boolean {
    return this.repository.recovered
  }

  get preferences(): Settings {
    return { ...this.data.backend, ...this.data.ui }
  }

  async load(): Promise<void> {
    const previouslyProtected = this.data.passwordRequired || Boolean(this.data.secret)

    this.password = ''
    this.secretError = false
    this.available = await this.secrets.isAvailable()
    this.data = await this.repository.load()
    if (previouslyProtected && !this.data.secret) this.data.passwordRequired = true
    this.secretError = this.data.passwordRequired
    const secret = this.data.secret

    if (!secret) return

    try {
      if (!this.available || secret.provider !== this.secrets.id) throw new Error('unavailable')
      const password = await this.secrets.decrypt(Buffer.from(secret.ciphertext, 'base64'))

      if (!password) throw new Error('empty protected password')
      this.password = serverConfigSchema.parse({ ...this.data.config, password }).password
      this.secretError = false
    } catch {
      this.secretError = true
    }
  }

  get secure(): boolean {
    return this.available
  }

  get secretLocked(): boolean {
    return (
      this.secretError ||
      ((this.data.passwordRequired || this.data.secret !== null) && !this.password)
    )
  }

  getConfig(forLaunch = false): ServerConfig {
    if (this.secretLocked && forLaunch) {
      throw new AppError(
        'SECRET_LOCKED',
        'Stored password is unavailable. Enter a new password before starting the server.',
      )
    }

    return { ...this.data.config, password: this.password }
  }

  async commit(next: StoredData): Promise<void> {
    const validated = storageSchema.parse(next)

    await this.repository.save(validated)
    this.data = validated
  }

  async changePassword(password: string): Promise<void> {
    await this.writeConfig({ ...this.data.config, password })
  }

  async applyPublicConfig(input: WebInput<'web.configuration.apply'>): Promise<void> {
    if (input.password.action === 'keep') {
      await this.commit({ ...this.data, config: { ...input.config, password: '' } })

      return
    }

    const password = input.password.action === 'replace' ? input.password.value : ''

    await this.writeConfig({ ...input.config, password })
  }

  async saveConfig(config: ServerConfig): Promise<ServerConfig> {
    const parsed = serverConfigSchema.parse(config)

    if (this.secretLocked && !parsed.password) {
      throw new AppError(
        'SECRET_LOCKED',
        'Stored password unavailable. Enter a new password to replace it.',
      )
    }

    return this.writeConfig(parsed)
  }

  private async writeConfig(config: ServerConfig): Promise<ServerConfig> {
    const parsed = serverConfigSchema.parse(config)

    this.available = await this.secrets.isAvailable()

    if (parsed.password && !this.available) {
      throw new AppError(
        'SECRET_UNAVAILABLE',
        'Secret storage unavailable. Password will not be stored in plaintext.',
      )
    }

    const secret = parsed.password
      ? {
          provider: this.secrets.id,
          ciphertext: (await this.secrets.encrypt(parsed.password)).toString('base64'),
        }
      : null

    await this.commit({
      ...this.data,
      config: { ...parsed, password: '' },
      secret,
      passwordRequired: Boolean(parsed.password),
    })
    this.password = parsed.password
    this.secretError = false

    return parsed
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    await this.commit({ ...this.data, ...splitSettings(settings) })

    return this.preferences
  }

  get backupRoot(): string {
    return this.data.backupDirectory ?? path.join(this.root, 'backups')
  }
}
