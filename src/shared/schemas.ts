import { z } from 'zod'

export const worldId = z
  .string()
  .min(1)
  .max(80)
  .regex(/^[\p{L}\p{N}_ -]+$/u)
  .refine(
    (s) => !s.endsWith(' ') && !/^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(s),
    'Недопустимое имя Windows',
  )
const argumentText = z
  .string()
  .max(128)
  .refine(
    (s) => !s.includes('"') && !Array.from(s).some((c) => c.charCodeAt(0) < 32),
    'Кавычки и управляющие символы недопустимы',
  )

export const serverConfigSchema = z
  .object({
    name: argumentText.min(1).default('GATE Research Facility'),
    password: argumentText.default(''),
    maxPlayers: z.number().int().min(1).max(24).default(6),
    port: z.number().int().min(1024).max(65535).default(7777),
    queryPort: z.number().int().min(1024).max(65535).default(27015),
    world: worldId.default('Cascade'),
    lanOnly: z.boolean().default(false),
  })
  .strict()
  .refine((c) => c.port !== c.queryPort, {
    message: 'Порты должны отличаться',
    path: ['queryPort'],
  })
export type ServerConfig = z.infer<typeof serverConfigSchema>
export const defaultServerConfig: ServerConfig = serverConfigSchema.parse({})

export const settingsSchema = z
  .object({
    language: z.enum(['ru', 'en']).default('ru'),
    launchAtLogin: z.boolean().default(false),
    startServerOnLaunch: z.boolean().default(false),
    closeToTray: z.boolean().default(true),
    notifications: z.boolean().default(true),
    updateBeforeStart: z.boolean().default(false),
    autoRestart: z.boolean().default(false),
    restartAttempts: z.number().int().min(1).max(5).default(3),
    backupEnabled: z.boolean().default(false),
    backupIntervalMinutes: z.number().int().min(15).max(10080).default(120),
    backupRetention: z.number().int().min(1).max(200).default(20),
    monitoringIntervalSeconds: z.number().int().min(2).max(30).default(2),
    logLevel: z.enum(['error', 'warn', 'info', 'debug']).default('info'),
  })
  .strict()
export type Settings = z.infer<typeof settingsSchema>
export const defaultSettings = settingsSchema.parse({})
export const backupManifestSchema = z.object({
  id: z.string().uuid(),
  createdAt: z.string().datetime(),
  serverName: z.string(),
  worldName: z.string().optional(),
  serverVersion: z.string().optional(),
  applicationVersion: z.string(),
  reason: z.enum(['manual', 'scheduled', 'update', 'restore']),
  size: z.number().nonnegative(),
})
export type BackupManifest = z.infer<typeof backupManifestSchema>
export const sandboxSaveSchema = z
  .object({
    world: worldId.optional(),
    revision: z.string().max(64),
    values: z.record(
      z.string().max(80),
      z.union([z.boolean(), z.number().finite(), z.string().max(1000)]),
    ),
  })
  .strict()
export type SandboxSave = z.infer<typeof sandboxSaveSchema>
