import dgram from 'node:dgram'
import os from 'node:os'

import type { ServerConfig } from '../../shared/server/config'
import type { NetworkInfo, PlayersInfo } from '../../shared/types'
import { queryPlayers as queryPlayersImpl } from '../abiotic/query'

export async function queryPlayers(port: number): Promise<PlayersInfo> {
  return queryPlayersImpl(port)
}

export async function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4')

    socket.once('error', () => {
      socket.close()
      resolve(true)
    })
    socket.bind({ port, address: '0.0.0.0', exclusive: true }, () => {
      socket.close()
      resolve(false)
    })
  })
}

export async function networkInfo(config: ServerConfig): Promise<NetworkInfo> {
  const addresses = Object.values(os.networkInterfaces())
    .flatMap((items) => items ?? [])
    .filter((item) => item.family === 'IPv4' && !item.internal)
    .map((item) => item.address)
  const ports = [config.port, config.queryPort, ...(config.lanOnly ? [14001] : [])]
  const checked = await Promise.all(
    ports.map(async (port) => ((await portInUse(port)) ? port : null)),
  )

  return {
    addresses,
    gamePort: config.port,
    queryPort: config.queryPort,
    conflicts: checked.filter((port): port is number => port !== null),
    checkedAt: new Date().toISOString(),
  }
}
