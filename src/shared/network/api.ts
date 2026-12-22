import { z } from 'zod'

import type { NetworkInfo } from './schema'

export const inputs = {
  'network.get': z.undefined(),
} as const

export interface Outputs {
  'network.get': NetworkInfo
}

export type Channel = keyof Outputs
export type Input<K extends Channel> = z.infer<(typeof inputs)[K]>
export type Method<K extends Channel> =
  Input<K> extends undefined
    ? () => Promise<Result<Outputs[K]>>
    : (input: Input<K>) => Promise<Result<Outputs[K]>>

import type { Result } from '../primitives/result'
