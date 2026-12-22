import dgram from 'node:dgram'
import os from 'node:os'

import { GameDig } from 'gamedig'
import { z } from 'zod'

import type { ServerConfig } from '../../shared/schemas'
import type { NetworkInfo, PlayersInfo } from '../../shared/types'

const querySchema = z
  .object({
    numplayers: z.number().optional(),
    maxplayers: z.number(),
    players: z
      .array(
        z.object({
          name: z.string().optional(),
          raw: z
            .object({ time: z.number().optional(), score: z.number().optional() })
            .passthrough()
            .optional(),
        }),
      )
      .default([]),
  })
  .passthrough()

export async function queryPlayers(port: number): Promise<PlayersInfo> {
  try {
    const result = querySchema.parse(
      await GameDig.query({
        type: 'abioticfactor',
        host: '127.0.0.1',
        port,
        givenPortOnly: true,
        socketTimeout: 1500,
        attemptTimeout: 2500,
        maxAttempts: 1,
        requestRules: false,
      }),
    )

    return {
      available: true,
      count: result.numplayers ?? null,
      max: result.maxplayers,
      players: result.players.flatMap((player) => {
        if (!player.name) return []

        return [{ name: player.name, time: player.raw?.time, score: player.raw?.score }]
      }),
    }
  } catch {
    return {
      available: false,
      count: null,
      max: null,
      players: [],
      message:
        'Steam Query не ответил. Сервер может запускаться, быть остановлен или не поддерживать запрос.',
    }
  }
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
