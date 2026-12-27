import fs from 'node:fs/promises'
import path from 'node:path'

import { z } from 'zod'

import { rejectLinks } from '../main/infra/filesystem'
import { invariant } from '../main/utils/errors'

const absoluteDirectory = z
  .string()
  .min(1)
  .refine((value) => path.isAbsolute(value))

export const backendConfigurationSchema = z
  .object({
    dataDirectory: absoluteDirectory,
    migrateFrom: absoluteDirectory.optional(),
    serverDirectory: absoluteDirectory.optional(),
    backupDirectory: absoluteDirectory.optional(),
  })
  .strict()

export type BackendConfiguration = z.infer<typeof backendConfigurationSchema>

export async function readBackendConfiguration(args: string[]): Promise<BackendConfiguration> {
  invariant(
    args.length === 2 && args[0] === '--config' && path.isAbsolute(args[1]),
    'BACKEND_CONFIGURATION',
    'Usage: node out/backend/index.js --config <absolute JSON path>',
  )
  const file = args[1]

  await rejectLinks(file)
  invariant(
    (await fs.stat(file)).size <= 65536,
    'BACKEND_CONFIGURATION',
    'Backend configuration is too large.',
  )

  return backendConfigurationSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')))
}
