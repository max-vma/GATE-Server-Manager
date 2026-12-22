import { z } from 'zod'

export const metricsSchema = z.object({
  time: z.number(),
  cpu: z.number().nullable(),
  memory: z.number().nullable(),
  uptime: z.number().nullable(),
  players: z.number().nullable(),
  maxPlayers: z.number().nullable(),
})

export type Metrics = z.infer<typeof metricsSchema>

export const playerSchema = z.object({
  name: z.string(),
  time: z.number().optional(),
  score: z.number().optional(),
})

export type Player = z.infer<typeof playerSchema>

export const playersInfoSchema = z.object({
  available: z.boolean(),
  players: z.array(playerSchema),
  count: z.number().nullable(),
  max: z.number().nullable(),
  message: z.string().optional(),
})

export type PlayersInfo = z.infer<typeof playersInfoSchema>
