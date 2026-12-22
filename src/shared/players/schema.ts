import { z } from 'zod'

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

export const adminDocumentSchema = z.object({
  source: z.string(),
  revision: z.string(),
  moderators: z.array(z.string().regex(/^\d{17}$/)),
})

export type AdminDocument = z.infer<typeof adminDocumentSchema>
