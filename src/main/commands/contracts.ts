import { z } from 'zod'

import { inputs, type Outputs } from '../../shared/contracts'
import { webInputs, type WebOnlyOutputs } from '../../shared/web-contracts'

// Internal commands are not exposed through the HTTP allowlist.
export const commandInputs = {
  ...inputs,
  ...webInputs,
  'server.autorestart': z.undefined(),
  'backups.scheduled': z.undefined(),
} as const

export interface CommandOutputs extends Outputs, WebOnlyOutputs {
  'server.autorestart': void
  'backups.scheduled': Outputs['backups.create']
}

export type Command = keyof CommandOutputs
export type CommandInput<K extends Command> = z.infer<(typeof commandInputs)[K]>
export type CommandHandlers = {
  [K in Command]: (input: CommandInput<K>) => Promise<CommandOutputs[K]> | CommandOutputs[K]
}

const UNLOCKED: ReadonlySet<Command> = new Set<Command>([
  'web.snapshot',
  'web.configuration.get',
  'app.snapshot',
  'app.info',
  'server.getStatus',
  'installation.get',
  'configuration.get',
  'sandbox.get',
  'worlds.list',
  'backups.list',
  'monitoring.getMetrics',
  'players.get',
  'players.getAdmins',
  'network.get',
  'settings.get',
  // Cancellation must remain available while installation owns the write lock.
  'installation.cancel',
])

const STOPPED: ReadonlySet<Command> = new Set<Command>([
  'web.worlds.delete',
  'web.backups.restore',
  'server.start',
  'server.autorestart',
  'installation.install',
  'installation.update',
  'installation.validate',
  'sandbox.save',
  'sandbox.import',
  'players.saveAdmins',
  'worlds.import',
  'worlds.export',
  'worlds.copy',
  'worlds.delete',
  'backups.create',
  'backups.scheduled',
  'backups.restore',
  'installation.selectDirectory',
  'installation.detectExistingServer',
])

export function commandPolicy(command: Command): { locked: boolean; stopped: boolean } {
  return { locked: !UNLOCKED.has(command), stopped: STOPPED.has(command) }
}
