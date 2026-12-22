import { z } from 'zod'

import type { ServerConfig, Settings } from './schemas'
import { sandboxSaveSchema, serverConfigSchema, settingsSchema, worldId } from './schemas'
import type {
  AdminDocument,
  AppInfo,
  BackupInfo,
  DirectorySelection,
  InstallationInfo,
  InstallProgress,
  LogLine,
  Metrics,
  NetworkInfo,
  PlayersInfo,
  Result,
  SandboxDocument,
  ServerState,
  Snapshot,
  WorldInfo,
} from './types'

const none = z.undefined()
const backupId = z.string().uuid()

export const inputs = {
  'app.snapshot': none,
  'app.info': none,
  'app.openLogs': none,
  'server.start': none,
  'server.stop': none,
  'server.restart': none,
  'server.forceStop': z.literal(true),
  'server.getStatus': none,
  'installation.selectDirectory': none,
  'installation.detectExistingServer': none,
  'installation.install': none,
  'installation.update': none,
  'installation.validate': none,
  'installation.cancel': none,
  'installation.get': none,
  'installation.openDirectory': none,
  'configuration.get': none,
  'configuration.save': serverConfigSchema,
  'configuration.reset': none,
  'sandbox.get': none,
  'sandbox.save': sandboxSaveSchema,
  'sandbox.import': none,
  'sandbox.export': none,
  'worlds.list': none,
  'worlds.import': none,
  'worlds.export': worldId,
  'worlds.copy': worldId,
  'worlds.delete': worldId,
  'worlds.open': worldId,
  'backups.list': none,
  'backups.create': none,
  'backups.restore': backupId,
  'backups.delete': backupId,
  'backups.export': backupId,
  'backups.selectDirectory': none,
  'monitoring.getMetrics': none,
  'players.get': none,
  'players.getAdmins': none,
  'players.saveAdmins': z
    .object({
      revision: z.string().max(64),
      moderators: z.array(z.string().regex(/^\d{17}$/)).max(100),
    })
    .strict(),
  'network.get': none,
  'settings.get': none,
  'settings.save': settingsSchema,
  'logs.export': none,
} as const
export interface Outputs {
  'app.snapshot': Snapshot
  'app.info': AppInfo
  'app.openLogs': void
  'server.start': void
  'server.stop': void
  'server.restart': void
  'server.forceStop': void
  'server.getStatus': ServerState
  'installation.selectDirectory': DirectorySelection | null
  'installation.detectExistingServer': DirectorySelection | null
  'installation.install': void
  'installation.update': void
  'installation.validate': void
  'installation.cancel': void
  'installation.get': InstallationInfo
  'installation.openDirectory': void
  'configuration.get': ServerConfig
  'configuration.save': ServerConfig
  'configuration.reset': ServerConfig
  'sandbox.get': SandboxDocument
  'sandbox.save': SandboxDocument
  'sandbox.import': SandboxDocument | null
  'sandbox.export': void
  'worlds.list': WorldInfo[]
  'worlds.import': void
  'worlds.export': void
  'worlds.copy': void
  'worlds.delete': void
  'worlds.open': void
  'backups.list': BackupInfo[]
  'backups.create': BackupInfo
  'backups.restore': void
  'backups.delete': void
  'backups.export': void
  'backups.selectDirectory': string | null
  'monitoring.getMetrics': Metrics[]
  'players.get': PlayersInfo
  'players.getAdmins': AdminDocument
  'players.saveAdmins': AdminDocument
  'network.get': NetworkInfo
  'settings.get': Settings
  'settings.save': Settings
  'logs.export': void
}
export type Channel = keyof Outputs
export type Input<K extends Channel> = z.infer<(typeof inputs)[K]>
export type Method<K extends Channel> =
  Input<K> extends undefined
    ? () => Promise<Result<Outputs[K]>>
    : (input: Input<K>) => Promise<Result<Outputs[K]>>
type Group<G extends string> = {
  [K in Channel as K extends `${G}.${infer M}` ? M : never]: Method<K>
}
export interface Events {
  status: ServerState
  logs: LogLine[]
  progress: InstallProgress
  metrics: Metrics
  navigate: string
}
type Subscribe<T> = (callback: (value: T) => void) => () => void
export interface Api {
  app: Group<'app'> & { onNavigate: Subscribe<string> }
  server: Group<'server'> & { onStatusChange: Subscribe<ServerState>; onLog: Subscribe<LogLine[]> }
  installation: Group<'installation'> & { onProgress: Subscribe<InstallProgress> }
  configuration: Group<'configuration'>
  sandbox: Group<'sandbox'>
  worlds: Group<'worlds'>
  backups: Group<'backups'>
  monitoring: Group<'monitoring'> & { onMetrics: Subscribe<Metrics> }
  players: Group<'players'>
  network: Group<'network'>
  settings: Group<'settings'>
  logs: Group<'logs'>
}
