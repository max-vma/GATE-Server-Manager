import type { ServerConfig } from '../../../shared/schemas'
import type { PublicConfig } from '../../../shared/web-contracts'

export function formConfig(config: PublicConfig): ServerConfig {
  return {
    name: config.name,
    maxPlayers: config.maxPlayers,
    port: config.port,
    queryPort: config.queryPort,
    world: config.world,
    lanOnly: config.lanOnly,
    password: '',
  }
}
