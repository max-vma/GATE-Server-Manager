import { z } from 'zod'

import type { DirectorySelection, InstallationInfo, InstallProgress } from './schema'

export const inputs = {
  'installation.selectDirectory': z.undefined(),
  'installation.detectExistingServer': z.undefined(),
  'installation.install': z.undefined(),
  'installation.update': z.undefined(),
  'installation.validate': z.undefined(),
  'installation.cancel': z.undefined(),
  'installation.get': z.undefined(),
  'installation.openDirectory': z.undefined(),
} as const

export interface Outputs {
  'installation.selectDirectory': DirectorySelection | null
  'installation.detectExistingServer': DirectorySelection | null
  'installation.install': void
  'installation.update': void
  'installation.validate': void
  'installation.cancel': void
  'installation.get': InstallationInfo
  'installation.openDirectory': void
}

export type Channel = keyof Outputs
export type Input<K extends Channel> = z.infer<(typeof inputs)[K]>
export type Method<K extends Channel> =
  Input<K> extends undefined
    ? () => Promise<Result<Outputs[K]>>
    : (input: Input<K>) => Promise<Result<Outputs[K]>>

export interface Events {
  progress: InstallProgress
}

export type Subscribe<T> = (callback: (value: T) => void) => () => void

export interface Api {
  installation: {
    selectDirectory: Method<'installation.selectDirectory'>
    detectExistingServer: Method<'installation.detectExistingServer'>
    install: Method<'installation.install'>
    update: Method<'installation.update'>
    validate: Method<'installation.validate'>
    cancel: Method<'installation.cancel'>
    get: Method<'installation.get'>
    openDirectory: Method<'installation.openDirectory'>
    onProgress: Subscribe<InstallProgress>
  }
}

import type { Result } from '../primitives/result'
