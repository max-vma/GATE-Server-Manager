import { z } from 'zod'

import { inputs, type Outputs } from './contracts'
import { type ServerConfig, serverConfigSchema, settingsSchema } from './schemas'
import type { Snapshot } from './types'

export interface PublicConfig extends Omit<ServerConfig, 'password'> {
  passwordSet: boolean
  passwordLocked: boolean
}

export interface PublicSnapshot extends Omit<Snapshot, 'config'> {
  config: PublicConfig
}

const publicConfigSchema = z
  .object(serverConfigSchema.shape)
  .omit({ password: true })
  .strict()
  .refine((config) => config.port !== config.queryPort, 'Ports must differ.')

export const passwordChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('keep') }).strict(),
  z
    .object({
      action: z.literal('replace'),
      value: serverConfigSchema.shape.password.unwrap().min(1),
    })
    .strict(),
  z.object({ action: z.literal('clear'), confirmed: z.literal(true) }).strict(),
])

// Transport-neutral allowlist. Desktop dialogs, paths and internal commands are never exposed.
export const webInputs = {
  'web.snapshot': z.undefined(),
  'web.configuration.get': z.undefined(),
  'web.configuration.save': publicConfigSchema,
  'web.configuration.apply': z
    .object({
      config: publicConfigSchema,
      password: passwordChangeSchema,
      revision: z.string().length(64).optional(),
    })
    .strict(),
  'web.password.change': passwordChangeSchema,
  'web.server.stop': z.object({ confirmed: z.literal(true) }).strict(),
  'web.server.restart': z.object({ confirmed: z.literal(true) }).strict(),
  'web.server.forceStop': z.object({ confirmed: z.literal(true) }).strict(),
  'web.worlds.delete': z
    .object({ id: inputs['worlds.delete'], confirmed: z.literal(true) })
    .strict(),
  'web.backups.restore': z
    .object({ id: inputs['backups.restore'], confirmed: z.literal(true) })
    .strict(),
  'web.backups.delete': z
    .object({ id: inputs['backups.delete'], confirmed: z.literal(true) })
    .strict(),
  'server.start': inputs['server.start'],
  'installation.install': inputs['installation.install'],
  'installation.update': inputs['installation.update'],
  'installation.validate': inputs['installation.validate'],
  'installation.cancel': inputs['installation.cancel'],
  'server.getStatus': inputs['server.getStatus'],
  'installation.get': inputs['installation.get'],
  'sandbox.get': inputs['sandbox.get'],
  'sandbox.save': inputs['sandbox.save'],
  'worlds.list': inputs['worlds.list'],
  'worlds.copy': inputs['worlds.copy'],
  'backups.list': inputs['backups.list'],
  'backups.create': inputs['backups.create'],
  'monitoring.getMetrics': inputs['monitoring.getMetrics'],
  'players.get': inputs['players.get'],
  'players.getAdmins': inputs['players.getAdmins'],
  'players.saveAdmins': inputs['players.saveAdmins'],
  'network.get': inputs['network.get'],
  'settings.get': inputs['settings.get'],
  'settings.save': inputs['settings.save'],
  'web.settings.save': z
    .object({ settings: settingsSchema, revision: z.string().length(64).optional() })
    .strict(),
} as const

export interface WebOnlyOutputs {
  'web.settings.save': Outputs['settings.save']
  'web.server.stop': void
  'web.server.restart': void
  'web.server.forceStop': void
  'web.worlds.delete': void
  'web.backups.restore': void
  'web.backups.delete': void
  'web.snapshot': PublicSnapshot
  'web.configuration.get': PublicConfig
  'web.configuration.save': PublicConfig
  'web.configuration.apply': PublicConfig
  'web.password.change': PublicConfig
}

export type WebCommand = keyof typeof webInputs
export type WebOutputs = Pick<Outputs & WebOnlyOutputs, WebCommand>
export type WebInput<K extends WebCommand> = z.infer<(typeof webInputs)[K]>

const READS: ReadonlySet<WebCommand> = new Set([
  'web.snapshot',
  'web.configuration.get',
  'server.getStatus',
  'installation.get',
  'sandbox.get',
  'worlds.list',
  'backups.list',
  'monitoring.getMetrics',
  'players.get',
  'players.getAdmins',
  'network.get',
  'settings.get',
])

export function webCommandPolicy(command: WebCommand): { mutates: boolean; cancellable: boolean } {
  return {
    mutates: !READS.has(command),
    cancellable: ['installation.install', 'installation.update', 'installation.validate'].includes(
      command,
    ),
  }
}
