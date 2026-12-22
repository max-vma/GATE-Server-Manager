import { z } from 'zod'

import type { BackupManifest } from './manifest'

export const backupId = z.string().uuid()

export const inputs = {
  'backups.list': z.undefined(),
  'backups.create': z.undefined(),
  'backups.restore': backupId,
  'backups.delete': backupId,
  'backups.export': backupId,
  'backups.selectDirectory': z.undefined(),
} as const

export interface Outputs {
  'backups.list': BackupInfo[]
  'backups.create': BackupInfo
  'backups.restore': void
  'backups.delete': void
  'backups.export': void
  'backups.selectDirectory': string | null
}

export type Channel = keyof Outputs
export type Input<K extends Channel> = z.infer<(typeof inputs)[K]>
export type Method<K extends Channel> =
  Input<K> extends undefined
    ? () => Promise<Result<Outputs[K]>>
    : (input: Input<K>) => Promise<Result<Outputs[K]>>

export interface BackupInfo extends BackupManifest {
  archiveSize: number
}

export type Subscribe<T> = (callback: (value: T) => void) => () => void

export interface Api {
  backups: {
    list: Method<'backups.list'>
    create: Method<'backups.create'>
    restore: Method<'backups.restore'>
    delete: Method<'backups.delete'>
    export: Method<'backups.export'>
    selectDirectory: Method<'backups.selectDirectory'>
  }
}

import type { Result } from '../primitives/result'
