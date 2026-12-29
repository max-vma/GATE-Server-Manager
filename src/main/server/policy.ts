import type { ServerConfig } from '../../shared/server/config'
import type { LogLine, ServerState } from '../../shared/types'
import type { ProcessIdentity } from '../process-driver'
import { normalizePath } from '../utils/paths'

export const RESTART_BASE_MS = 5000
export const RESTART_MAX_MS = 120000
export const SPAWN_GRACE_MS = 15000
export const CREATION_SKEW_MS = 2000
export const GRACEFUL_UNCONFIRMED_MESSAGE =
  'Мягкая остановка не подтверждена. Сначала выполните Force World Save в игре (ESC → Player Management → Admin). Затем используйте «Принудительно завершить» в аварийном блоке на панели обзора. Несохранённый прогресс может быть потерян.'

export const STOPPED_STATE: Partial<ServerState> = {
  status: 'stopped',
  ready: false,
  pid: undefined,
  startedAt: undefined,
  launchConfig: undefined,
}

export function readyState(ready: boolean): Partial<ServerState> {
  return {
    status: ready ? 'running' : 'starting',
    ready,
    message: ready
      ? 'Steam Query responds. Game connection not verified.'
      : 'Process exists, Query not responding.',
  }
}

export function startFailureState(previous: ServerState['status']): Partial<ServerState> {
  return {
    status: previous === 'crashed' ? 'crashed' : 'error',
    pid: undefined,
    message: 'Start failed. Check log and system dependencies.',
  }
}

export function sameProcess(
  a: ProcessIdentity,
  b: ProcessIdentity,
  platform: NodeJS.Platform = process.platform,
): boolean {
  return (
    a.pid === b.pid &&
    a.created === b.created &&
    normalizePath(a.executable, platform) === normalizePath(b.executable, platform)
  )
}

export function restartDelay(attempt: number, max: number): number | null {
  return attempt >= max ? null : Math.min(RESTART_MAX_MS, RESTART_BASE_MS * 2 ** attempt)
}

export function launchConfigOf(config: ServerConfig): Omit<ServerConfig, 'password'> {
  return {
    name: config.name,
    world: config.world,
    port: config.port,
    queryPort: config.queryPort,
    maxPlayers: config.maxPlayers,
    lanOnly: config.lanOnly,
  }
}

export function matchProcess(
  identity: ProcessIdentity | undefined,
  candidates: ProcessIdentity[],
  launchedPid: number | undefined,
  launchedAt: number,
): ProcessIdentity | undefined {
  const current = identity
    ? candidates.find((candidate) => sameProcess(identity, candidate))
    : candidates.find((candidate) => candidate.pid === launchedPid)

  if (
    !current &&
    !identity &&
    candidates.length === 1 &&
    Date.parse(candidates[0].created.split('#', 1)[0]) >= launchedAt - CREATION_SKEW_MS
  ) {
    return candidates[0]
  }

  return current
}

export function exitOutcome(manual: boolean): {
  state: Partial<ServerState>
  text: string
  level: LogLine['level']
} {
  return {
    state: {
      status: manual ? 'stopped' : 'crashed',
      ready: false,
      pid: undefined,
      startedAt: undefined,
      message: manual ? undefined : 'Process exited. Reason may be in server log.',
    },
    text: manual ? 'Server stopped by user.' : 'Server process exited.',
    level: manual ? 'SYSTEM' : 'ERROR',
  }
}
