import { z } from 'zod'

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
