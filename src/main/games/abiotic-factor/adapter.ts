import path from 'node:path'

import type { ServerConfig } from '../../../shared/schemas'

export interface GameAdapter {
  id: string
  appId: string
  executable(root: string): string
  worlds(root: string): string
  saved(root: string): string
  args(config: ServerConfig, redact?: boolean): string[]
}
export const abiotic: GameAdapter = {
  id: 'abioticfactor',
  appId: '2857200',
  executable: (root) =>
    path.join(root, 'AbioticFactor', 'Binaries', 'Win64', 'AbioticFactorServer-Win64-Shipping.exe'),
  saved: (root) => path.join(root, 'AbioticFactor', 'Saved'),
  worlds: (root) => path.join(root, 'AbioticFactor', 'Saved', 'SaveGames', 'Server', 'Worlds'),
  args: (c, redact = false) => [
    '-log',
    '-newconsole',
    '-useperfthreads',
    `-SteamServerName=${c.name}`,
    `-MaxServerPlayers=${c.maxPlayers}`,
    `-PORT=${c.port}`,
    `-QueryPort=${c.queryPort}`,
    `-WorldSaveName=${c.world}`,
    ...(c.password ? [`-ServerPassword=${redact ? '••••••••' : c.password}`] : []),
    ...(c.lanOnly ? ['-LANOnly'] : []),
  ],
}
export const STEAMCMD_URL = 'https://steamcdn-a.akamaihd.net/client/installer/steamcmd.zip'
