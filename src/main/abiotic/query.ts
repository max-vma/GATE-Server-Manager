import { GameDig } from 'gamedig'
import { z } from 'zod'

import type { PlayersInfo } from '../../shared/types'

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
        'Steam Query did not respond. Server may be starting, stopped, or not support query.',
    }
  }
}
