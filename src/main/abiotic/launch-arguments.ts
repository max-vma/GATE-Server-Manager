import type { ServerConfig } from '../../shared/server/config'

export function buildLaunchArgs(config: ServerConfig, redact = false): string[] {
  return [
    '-log',
    '-useperfthreads',
    `-SteamServerName=${config.name}`,
    `-MaxServerPlayers=${config.maxPlayers}`,
    `-PORT=${config.port}`,
    `-QueryPort=${config.queryPort}`,
    `-WorldSaveName=${config.world}`,
    ...(config.password ? [`-ServerPassword=${redact ? '••••••••' : config.password}`] : []),
    ...(config.lanOnly ? ['-LANOnly'] : []),
  ]
}
