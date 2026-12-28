import fs from 'node:fs/promises'
import path from 'node:path'

import { exists, rejectLinks, writable } from '../main/infra/filesystem'
import { inspectInstallationTarget } from '../main/installation-target'
import type { SettingsService } from '../main/settings'
import { invariant } from '../main/utils/errors'
import { isDriveRoot, normalizePath, pathsOverlap } from '../main/utils/paths'
import type { BackendConfiguration } from './configuration'

export function validateManagerBase(base: string, systemDirectories: string[]): void {
  invariant(
    !isDriveRoot(base) && !systemDirectories.some((root) => pathsOverlap(root, base)),
    'UNSAFE_DIRECTORY',
    'The manager must be outside drive roots and protected system folders.',
  )
}

export function validateDataSeparation(config: BackendConfiguration, directories: string[]): void {
  const roots = [config.dataDirectory, ...(config.migrateFrom ? [config.migrateFrom] : [])]

  invariant(
    !directories.some((directory) => roots.some((root) => pathsOverlap(root, directory))),
    'UNSAFE_DIRECTORY',
    'Installation and backups must be outside manager data and migration sources.',
  )
}

export async function steamDirectory(base: string, data: string): Promise<string> {
  const legacy = path.join(data, 'steamcmd')

  return (await exists(legacy)) ? legacy : path.join(base, 'steamcmd')
}

export function validateManagedPath(
  directory: string,
  protectedDirectories: string[],
  base?: string,
): void {
  const managed =
    base &&
    ['server', 'backups'].some(
      (name) => normalizePath(directory) === normalizePath(path.join(base, name)),
    )

  invariant(!isDriveRoot(directory), 'UNSAFE_DIRECTORY', 'Select a folder, not a drive root.')
  invariant(
    !protectedDirectories.some(
      (root) =>
        pathsOverlap(root, directory) && !(managed && normalizePath(root) === normalizePath(base)),
    ),
    'UNSAFE_DIRECTORY',
    'Directories must be outside protected manager/system folders.',
  )
}

async function createDirectory(directory: string): Promise<void> {
  await rejectLinks(directory)
  await fs.mkdir(directory, { recursive: true })
  await writable(directory)
}

export async function automaticReferences(
  settings: SettingsService,
  config: BackendConfiguration,
  options: { base: string; protectedDirectories: string[]; fresh: boolean },
): Promise<BackendConfiguration> {
  const next = { ...config }
  const roots = [
    ...options.protectedDirectories,
    config.dataDirectory,
    ...(config.migrateFrom ? [config.migrateFrom] : []),
  ]

  if (!settings.data.directory && !config.serverDirectory && !config.installDirectory) {
    next.installDirectory = path.join(options.base, 'server')
    validateDataSeparation(config, [next.installDirectory])
    validateManagedPath(next.installDirectory, roots, options.base)
    await createDirectory(next.installDirectory)
    await inspectInstallationTarget(next.installDirectory)
  }

  if (options.fresh && !settings.data.backupDirectory && !config.backupDirectory) {
    next.backupDirectory = path.join(options.base, 'backups')
    validateDataSeparation(config, [next.backupDirectory])
    validateManagedPath(next.backupDirectory, roots, options.base)
    await createDirectory(next.backupDirectory)
  }

  return next
}
