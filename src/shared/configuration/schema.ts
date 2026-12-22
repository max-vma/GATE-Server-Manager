import { z } from 'zod'

export const sandboxSaveSchema = z
  .object({
    revision: z.string().max(64),
    values: z.record(
      z.string().max(80),
      z.union([z.boolean(), z.number().finite(), z.string().max(1000)]),
    ),
  })
  .strict()

export type SandboxSave = z.infer<typeof sandboxSaveSchema>
