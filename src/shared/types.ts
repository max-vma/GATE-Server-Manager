import type { BackupManifest, ServerConfig, Settings } from './schemas'

export type ServerStatus =
  | 'not_installed'
  | 'stopped'
  | 'starting'
  | 'running'
  | 'stopping'
  | 'crashed'
  | 'error'
  | 'unknown'
const ACTIVE_SERVER_STATUSES: readonly ServerStatus[] = [
  'starting',
  'running',
  'stopping',
  'unknown',
]

export function isServerActive(status: ServerStatus): boolean {
  return ACTIVE_SERVER_STATUSES.includes(status)
}

export interface ServerState {
  status: ServerStatus
  pid?: number
  startedAt?: number
  ready: boolean
  message?: string
  restartAttempt: number
  launchConfig?: Omit<ServerConfig, 'password'>
}
export interface LogLine {
  id: number
  time: string
  level: 'INFO' | 'WARNING' | 'ERROR' | 'DEBUG' | 'SYSTEM'
  text: string
  source: 'server' | 'installation' | 'app'
}
export interface InstallProgress {
  active: boolean
  stage: string
  percent?: number
  bytesPerSecond?: number
  error?: string
}
export interface InstallationInfo {
  directory: string | null
  installed: boolean
  steamcmd: boolean
  freeBytes: number | null
  sizeBytes: number | null
  buildId: string | null
  updatedAt: string | null
}
export interface DirectorySelection {
  directory: string
  freeBytes: number
  entries: number
  existingServer: boolean
}
export interface Metrics {
  time: number
  cpu: number | null
  memory: number | null
  uptime: number | null
  players: number | null
  maxPlayers: number | null
}
export interface Player {
  name: string
  time?: number
  score?: number
}
export interface PlayersInfo {
  available: boolean
  players: Player[]
  count: number | null
  max: number | null
  message?: string
}
export interface WorldInfo {
  id: string
  size: number
  modifiedAt: string
  active: boolean
}
export interface BackupInfo extends BackupManifest {
  archiveSize: number
}
export interface SandboxDocument {
  world?: string
  source: string
  revision: string
  values: Record<string, string>
  exists: boolean
}
export interface AdminDocument {
  source: string
  revision: string
  moderators: string[]
}
export interface NetworkInfo {
  addresses: string[]
  gamePort: number
  queryPort: number
  conflicts: number[]
  checkedAt: string
  externalIP?: string
  upnpStatus?: 'upnp' | 'checking' | 'failed' | 'none'
  mappedPorts?: number[]
  upnpMessage?: string
}
export interface AppInfo {
  capabilities?: { desktop: boolean; fileTransfers: boolean; localDirectories: boolean }
  passwordSet?: boolean
  configurationRevision?: string
  settingsRevision?: string
  version: string
  userData: string
  backupDirectory: string
  secureStorage: boolean
  secretLocked: boolean
  settingsRecovered: boolean
  insecureRemoteHttp?: boolean
  platform: string
}
export interface Snapshot {
  server: ServerState
  config: ServerConfig
  settings: Settings
  installation: InstallationInfo
  progress: InstallProgress
  app: AppInfo
  logs: LogLine[]
  metrics: Metrics[]
}
export type Result<T> =
  { ok: true; data: T } | { ok: false; error: { code: string; message: string; details: string } }
