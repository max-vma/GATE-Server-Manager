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
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine(
    (config) => !config.serverDirectory || !config.installDirectory,
    'Use serverDirectory or installDirectory, not both.',
  )

export type BackendConfiguration = z.infer<typeof backendConfigurationSchema>
export type HttpConfiguration = NonNullable<BackendConfiguration['http']>

function parseConfiguration(input: unknown): BackendConfiguration {
  const environmentHttp = {
    host: process.env.GATE_HTTP_HOST,
    port: process.env.GATE_HTTP_PORT ? Number(process.env.GATE_HTTP_PORT) : undefined,
  }
  const hasEnvironmentHttp = Object.values(environmentHttp).some((value) => value !== undefined)

  if (!hasEnvironmentHttp || !input || typeof input !== 'object') {
    return backendConfigurationSchema.parse(input)
  }

  const record = input as Record<string, unknown>
  const currentHttp =
    record.http && typeof record.http === 'object' ? (record.http as Record<string, unknown>) : {}

  return backendConfigurationSchema.parse({
    ...record,
    http: {
      ...currentHttp,
      ...Object.fromEntries(
        Object.entries(environmentHttp).filter(([, value]) => value !== undefined),
      ),
    },
  })
}

export async function readBackendConfiguration(
  args: string[],
  base?: string,
): Promise<BackendConfiguration> {
  if (!args.length && base) {
    const file = path.join(base, 'backend.json')

    await rejectLinks(file)
    if (await exists(file)) return readBackendConfiguration(['--config', file])

    return parseConfiguration({ dataDirectory: path.join(base, 'data') })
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

  return parseConfiguration(JSON.parse(await fs.readFile(file, 'utf8')))
}
