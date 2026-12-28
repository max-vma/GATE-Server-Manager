import fs from 'node:fs/promises'
import path from 'node:path'

import { z } from 'zod'

import { exists, rejectLinks } from '../main/infra/filesystem'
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
    installDirectory: absoluteDirectory.optional(),
    backupDirectory: absoluteDirectory.optional(),
    http: z
      .object({
        host: z.enum(['127.0.0.1', '0.0.0.0']).default('127.0.0.1'),
        port: z.number().int().min(1024).max(65535).default(3210),
        allowRemote: z.boolean().default(false),
        publicOrigin: z
          .string()
          .url()
          .refine((value) => {
            const url = new URL(value)

            return (
              url.protocol === 'https:' && url.origin === value && !url.username && !url.password
            )
          })
          .optional(),
      })
      .strict()
      .refine(
        (http) => http.host === '127.0.0.1' || (http.allowRemote && http.publicOrigin),
        'Remote access requires explicit consent and an HTTPS public origin.',
      )
      .optional(),
  })
  .strict()
  .refine(
    (config) => !config.serverDirectory || !config.installDirectory,
    'Use serverDirectory or installDirectory, not both.',
  )

export type BackendConfiguration = z.infer<typeof backendConfigurationSchema>
export type HttpConfiguration = NonNullable<BackendConfiguration['http']>

export async function readBackendConfiguration(
  args: string[],
  base?: string,
): Promise<BackendConfiguration> {
  if (!args.length && base) {
    const file = path.join(base, 'backend.json')

    await rejectLinks(file)
    if (await exists(file)) return readBackendConfiguration(['--config', file])

    return backendConfigurationSchema.parse({ dataDirectory: path.join(base, 'data') })
  }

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
