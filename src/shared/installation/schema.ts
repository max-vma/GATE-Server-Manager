import { z } from 'zod'

export const installProgressSchema = z.object({
  active: z.boolean(),
  stage: z.string(),
  percent: z.number().min(0).max(100).optional(),
  bytesPerSecond: z.number().optional(),
  error: z.string().optional(),
})

export type InstallProgress = z.infer<typeof installProgressSchema>

export const installationInfoSchema = z.object({
  directory: z.string().nullable(),
  installed: z.boolean(),
  steamcmd: z.boolean(),
  freeBytes: z.number().nullable(),
  sizeBytes: z.number().nullable(),
  buildId: z.string().nullable(),
  updatedAt: z.string().nullable(),
})

export type InstallationInfo = z.infer<typeof installationInfoSchema>

export const directorySelectionSchema = z.object({
  directory: z.string(),
  freeBytes: z.number(),
  entries: z.number().int().nonnegative(),
  existingServer: z.boolean(),
})

export type DirectorySelection = z.infer<typeof directorySelectionSchema>
