import path from 'node:path'

import { z } from 'zod'

import { serverConfigSchema } from '../../shared/server'
import { type Settings, settingsSchema } from '../../shared/settings'
import { AppError } from '../utils/errors'

export const uiPreferencesSchema = settingsSchema.pick({
  language: true,
  launchAtLogin: true,
  closeToTray: true,
  notifications: true,
})
export const backendSettingsSchema = settingsSchema.omit({
  language: true,
  launchAtLogin: true,
  closeToTray: true,
  notifications: true,
})
const directory = z
  .string()
  .min(1)
  .refine((value) => path.isAbsolute(value))
  .nullable()
  .default(null)
const ciphertext = z
  .string()
  .min(1)
  .max(65536)
  .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/)

export const storageSchema = z
  .object({
    schemaVersion: z.literal(2),
    backend: backendSettingsSchema,
    ui: uiPreferencesSchema,
    config: serverConfigSchema.safeExtend({ password: z.literal('').default('') }),
    secret: z
      .object({ provider: z.string().min(1).max(100), ciphertext })
      .strict()
      .nullable()
      .default(null),
    passwordRequired: z.boolean().default(false),
    directory,
    backupDirectory: directory,
    updatedAt: z.string().nullable().default(null),
    migration: z
      .object({ source: z.string(), revision: z.string(), completedAt: z.string() })
      .strict()
      .optional(),
  })
  .strict()

export type StoredData = z.infer<typeof storageSchema>

export function splitSettings(settings: Settings): Pick<StoredData, 'backend' | 'ui'> {
  const { language, launchAtLogin, closeToTray, notifications, ...backend } =
    settingsSchema.parse(settings)

  return { backend, ui: { language, launchAtLogin, closeToTray, notifications } }
}

export function defaultStoredData(): StoredData {
  return storageSchema.parse({ schemaVersion: 2, backend: {}, ui: {}, config: {} })
}

const legacySchema = z.object({
  schemaVersion: z.union([z.literal(0), z.literal(1)]),
  settings: settingsSchema,
  config: serverConfigSchema,
  encryptedPassword: z.string().default(''),
  directory,
  backupDirectory: directory,
  updatedAt: z.string().nullable().default(null),
})

export function migrateSettings(raw: unknown): StoredData {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'schemaVersion' in raw &&
    typeof raw.schemaVersion === 'number' &&
    raw.schemaVersion > 2
  ) {
    throw new AppError(
      'SETTINGS_VERSION',
      'Settings were written by a newer manager; refusing to overwrite them.',
    )
  }

  if (typeof raw === 'object' && raw !== null && 'schemaVersion' in raw && raw.schemaVersion === 2)
    return storageSchema.parse(raw)
  const legacy = legacySchema.parse(raw)

  return storageSchema.parse({
    schemaVersion: 2,
    ...splitSettings(legacy.settings),
    config: { ...legacy.config, password: '' },
    secret: legacy.encryptedPassword
      ? { provider: 'electron-safe-storage', ciphertext: legacy.encryptedPassword }
      : null,
    passwordRequired: Boolean(legacy.encryptedPassword || legacy.config.password),
    directory: legacy.directory,
    backupDirectory: legacy.backupDirectory,
    updatedAt: legacy.updatedAt,
  })
}
