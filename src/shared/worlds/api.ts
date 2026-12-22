import { z } from 'zod'

import { worldId } from '../server/config'
import type { WorldInfo } from './schema'

export const inputs = {
  'worlds.list': z.undefined(),
  'worlds.import': z.undefined(),
  'worlds.export': worldId,
  'worlds.copy': worldId,
  'worlds.delete': worldId,
  'worlds.open': worldId,
} as const

export interface Outputs {
  'worlds.list': WorldInfo[]
  'worlds.import': void
  'worlds.export': void
  'worlds.copy': void
  'worlds.delete': void
  'worlds.open': void
}

export type Channel = keyof Outputs
export type Input<K extends Channel> = z.infer<(typeof inputs)[K]>
export type Method<K extends Channel> =
  Input<K> extends undefined
    ? () => Promise<Result<Outputs[K]>>
    : (input: Input<K>) => Promise<Result<Outputs[K]>>

import type { Result } from '../primitives/result'
