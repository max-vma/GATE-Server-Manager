import { z } from 'zod'

import type { AdminDocument, PlayersInfo } from './schema'

export const inputs = {
  'players.get': z.undefined(),
  'players.getAdmins': z.undefined(),
  'players.saveAdmins': z
    .object({
      revision: z.string().max(64),
      moderators: z.array(z.string().regex(/^\d{17}$/)).max(100),
    })
    .strict(),
} as const

export interface Outputs {
  'players.get': PlayersInfo
  'players.getAdmins': AdminDocument
  'players.saveAdmins': AdminDocument
}

export type Channel = keyof Outputs
export type Input<K extends Channel> = z.infer<(typeof inputs)[K]>
export type Method<K extends Channel> =
  Input<K> extends undefined
    ? () => Promise<Result<Outputs[K]>>
    : (input: Input<K>) => Promise<Result<Outputs[K]>>

import type { Result } from '../primitives/result'
