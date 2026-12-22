import type { ServerConfig } from '../../shared/schemas'
import type { LogLine, ServerState } from '../../shared/types'
import type { ProcessIdentity } from './process-driver'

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
      ? 'Steam Query отвечает. Игровое соединение не проверялось.'
      : 'Процесс существует, Query не отвечает.',
  }
}

export function startFailureState(previous: ServerState['status']): Partial<ServerState> {
  return {
    status: previous === 'crashed' ? 'crashed' : 'error',
    pid: undefined,
    message: 'Запуск не удался. Проверьте журнал и системные зависимости.',
  }
}

export function sameProcess(a: ProcessIdentity, b: ProcessIdentity): boolean {
  return (
    a.pid === b.pid &&
    a.created === b.created &&
    a.executable.toLowerCase() === b.executable.toLowerCase()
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
    Date.parse(candidates[0].created) >= launchedAt - CREATION_SKEW_MS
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
      message: manual
        ? undefined
        : 'Процесс завершился. Причина может быть указана в журнале сервера.',
    },
    text: manual ? 'Сервер остановлен пользователем.' : 'Процесс сервера завершился.',
    level: manual ? 'SYSTEM' : 'ERROR',
  }
}
