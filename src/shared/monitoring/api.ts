import { z } from 'zod'

import type { Metrics, PlayersInfo } from './schema'

export const inputs = {
  'monitoring.getMetrics': z.undefined(),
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
  'monitoring.getMetrics': Metrics[]
  'players.get': PlayersInfo
  'players.getAdmins': AdminDocument
  'players.saveAdmins': AdminDocument
}

export interface AdminDocument {
  source: string
  revision: string
  moderators: string[]
}

export type Channel = keyof Outputs
export type Input<K extends Channel> = z.infer<(typeof inputs)[K]>
export type Method<K extends Channel> =
  Input<K> extends undefined
    ? () => Promise<Result<Outputs[K]>>
    : (input: Input<K>) => Promise<Result<Outputs[K]>>

export interface Events {
  metrics: Metrics
}

export type Subscribe<T> = (callback: (value: T) => void) => () => void

export interface Api {
  monitoring: {
    getMetrics: Method<'monitoring.getMetrics'>
    onMetrics: Subscribe<Metrics>
  }
  players: {
    get: Method<'players.get'>
    getAdmins: Method<'players.getAdmins'>
    saveAdmins: Method<'players.saveAdmins'>
  }
}

import type { Result } from '../primitives/result'
