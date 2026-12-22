import fs from 'node:fs/promises'
import path from 'node:path'

import { z } from 'zod'

import {
  type ServerConfig,
  serverConfigSchema,
  type Settings,
  settingsSchema,
} from '../../shared/schemas'
import { AppError } from '../utils/errors'
import { atomicWrite, exists } from './filesystem'

const storageSchema = z.object({
  schemaVersion: z.literal(1),
  settings: settingsSchema,
  config: serverConfigSchema,
  encryptedPassword: z.string().default(''),
  directory: z.string().nullable().default(null),
  backupDirectory: z.string().nullable().default(null),
  updatedAt: z.string().nullable().default(null),
})

export type StoredData = z.infer<typeof storageSchema>
export interface SecretStorage {
  isAvailable(): Promise<boolean>
  encrypt(value: string): Promise<Buffer>
  decrypt(value: Buffer): Promise<string>
}

export function migrateSettings(raw: unknown): StoredData {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'schemaVersion' in raw &&
    raw.schemaVersion === 0
  ) {
    return storageSchema.parse({ ...raw, schemaVersion: 1 })
  }

  return storageSchema.parse(raw)
}

export class SettingsService {
  data: StoredData = storageSchema.parse({ schemaVersion: 1, settings: {}, config: {} })

  recovered = false

  private available = false

  private password = ''

  private secretError = false

  private file: string

  constructor(
    public root: string,
    private secrets: SecretStorage,
  ) {
    this.file = path.join(root, 'settings.json')
  }

  async load(): Promise<void> {
    this.available = await this.secrets.isAvailable()
    if (!(await exists(this.file))) return

    try {
      this.data = migrateSettings(JSON.parse(await fs.readFile(this.file, 'utf8')))
    } catch {
      this.recovered = true
      await fs.copyFile(this.file, `${this.file}.corrupt-${Date.now()}`)

      try {
        this.data = migrateSettings(JSON.parse(await fs.readFile(`${this.file}.bak`, 'utf8')))
      } catch {
        /* Preserved corrupt file; safe defaults remain in memory. */
      }
    }

    if (this.data.encryptedPassword) {
      try {
        if (!this.available) throw new Error('unavailable')
        this.password = await this.secrets.decrypt(
          Buffer.from(this.data.encryptedPassword, 'base64'),
        )
      } catch {
        this.secretError = true
      }
    }
  }

  get secure(): boolean {
    return this.available
  }

  get secretLocked(): boolean {
    return this.secretError
  }

  getConfig(forLaunch = false): ServerConfig {
    if (this.secretError && forLaunch)
      throw new AppError(
        'SECRET_LOCKED',
        'Не удалось расшифровать пароль в текущей учётной записи Windows. Задайте новый пароль в настройках сервера.',
      )

    return { ...this.data.config, password: this.password }
  }

  async commit(next: StoredData): Promise<void> {
    const validated = storageSchema.parse(next)

    // Never serialize a plaintext secret, including migration inputs.
    validated.config.password = ''
    if ((await exists(this.file)) && !this.recovered)
      await fs.copyFile(this.file, `${this.file}.bak`)
    await atomicWrite(this.file, JSON.stringify(validated, null, 2))
    this.data = validated
  }

  async saveConfig(config: ServerConfig): Promise<ServerConfig> {
    const parsed = serverConfigSchema.parse(config)

    if (this.secretError && !parsed.password)
      throw new AppError(
        'SECRET_LOCKED',
        'Сохранённый пароль недоступен. Введите новый пароль, чтобы заменить его.',
      )
    this.available = await this.secrets.isAvailable()
    if (parsed.password && !this.secure)
      throw new AppError(
        'SECRET_UNAVAILABLE',
        'Windows safeStorage недоступен. Пароль не будет сохранён открытым текстом.',
      )
    const encryptedPassword = parsed.password
      ? (await this.secrets.encrypt(parsed.password)).toString('base64')
      : ''

    await this.commit({ ...this.data, config: { ...parsed, password: '' }, encryptedPassword })
    this.password = parsed.password
    this.secretError = false

    return parsed
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    await this.commit({ ...this.data, settings })

    return this.data.settings
  }

  get backupRoot(): string {
    return this.data.backupDirectory ?? path.join(this.root, 'backups')
  }
}
