import { z } from 'zod'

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
