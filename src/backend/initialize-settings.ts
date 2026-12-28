import fs from 'node:fs/promises'
import path from 'node:path'

import { executable } from '../main/abiotic'
import { exists, rejectLinks } from '../main/infra/filesystem'
import { inspectInstallationTarget } from '../main/installation-target'
import { migrateSettings, type SettingsService, type StoredData } from '../main/settings'
import { copySettings } from '../main/settings/migration'
import { readSettingsText } from '../main/settings/repository'
import { invariant } from '../main/utils/errors'
import { pathsOverlap } from '../main/utils/paths'
import type { BackendConfiguration } from './configuration'
import {
  automaticReferences,
  validateDataSeparation,
  validateManagedPath,
} from './managed-directories'

async function validateDirectory(
  directory: string,
  protectedDirectories: string[],
  base?: string,
): Promise<void> {
  validateManagedPath(directory, protectedDirectories, base)
  await rejectLinks(directory)
  invariant(
    (await fs.stat(directory)).isDirectory(),
    'DIRECTORY_MISSING',
    'Attached directory does not exist.',
  )
}

async function validateConfiguredPaths(
  config: BackendConfiguration,
  protectedDirectories: string[],
  base?: string,
): Promise<void> {
  validateDataSeparation(
    config,
    [config.serverDirectory, config.installDirectory, config.backupDirectory].filter(
      (value): value is string => Boolean(value),
    ),
  )
  const protectedRoots = [
    ...protectedDirectories,
    config.dataDirectory,
    ...(config.migrateFrom ? [config.migrateFrom] : []),
  ]

  if (config.serverDirectory) {
    await validateDirectory(config.serverDirectory, protectedRoots, base)
    await rejectLinks(executable(config.serverDirectory))
    invariant(
      await exists(executable(config.serverDirectory)),
      'EXE_MISSING',
      'Attached installation is missing its expected executable.',
    )
  }

  if (config.backupDirectory) await validateDirectory(config.backupDirectory, protectedRoots, base)

  if (config.installDirectory) {
    await validateDirectory(config.installDirectory, protectedRoots, base)
    await inspectInstallationTarget(config.installDirectory)
  }

  const installation = config.serverDirectory ?? config.installDirectory

  invariant(
    !installation || !config.backupDirectory || !pathsOverlap(installation, config.backupDirectory),
    'NESTED_BACKUPS',
    'Installation and backup directories must be separate.',
  )
}

function validateReferences(next: StoredData): void {
  const source = next.migration?.source

  if (source) {
    if (next.directory)
      invariant(
        !pathsOverlap(source, next.directory),
        'UNSAFE_DIRECTORY',
        'The original migration directory cannot become an installation.',
      )
    if (next.backupDirectory)
      invariant(
        !pathsOverlap(source, next.backupDirectory),
        'UNSAFE_DIRECTORY',
        'The original migration directory cannot become a writable backup repository.',
      )
  }

  if (next.directory && next.backupDirectory) {
    invariant(
      !pathsOverlap(next.directory, next.backupDirectory),
      'NESTED_BACKUPS',
      'Installation and backup directories must be separate.',
    )
  }
}

async function applyReferences(
  settings: SettingsService,
  config: BackendConfiguration,
): Promise<void> {
  const next = {
    ...settings.data,
    directory: config.serverDirectory ?? config.installDirectory ?? settings.data.directory,
    backupDirectory: config.backupDirectory ?? settings.data.backupDirectory,
  }

  validateReferences(next)

  if (
    next.directory !== settings.data.directory ||
    next.backupDirectory !== settings.data.backupDirectory
  ) {
    next.passwordRequired ||= Boolean(
      next.directory && !next.secret && (await exists(executable(next.directory))),
    )
    await settings.commit(next)
  }
}

function documentVersion(text: string | null): number | undefined {
  try {
    const raw: unknown = JSON.parse(text ?? 'null')

    if (
      typeof raw === 'object' &&
      raw !== null &&
      'schemaVersion' in raw &&
      typeof raw.schemaVersion === 'number' &&
      Number.isInteger(raw.schemaVersion) &&
      raw.schemaVersion >= 0
    ) {
      if (raw.schemaVersion === 2) migrateSettings(raw)

      return raw.schemaVersion
    }
  } catch {
    // The repository owns corruption recovery for a current-format target.
  }

  return undefined
}

async function requireCurrentTarget(directory: string): Promise<void> {
  const file = path.join(directory, 'settings.json')
  const primaryVersion = documentVersion(await readSettingsText(file))
  const version = primaryVersion ?? documentVersion(await readSettingsText(`${file}.bak`))

  invariant(
    version !== 0 && version !== 1,
    'MIGRATION_REQUIRED',
    'Legacy settings must be copied to a separate dataDirectory using migrateFrom.',
  )
}

export async function initializeBackendSettings(
  settings: SettingsService,
  config: BackendConfiguration,
  protectedDirectories: string[],
  base?: string,
): Promise<void> {
  await validateConfiguredPaths(config, protectedDirectories, base)
  if (config.migrateFrom)
    await copySettings(config.migrateFrom, config.dataDirectory, {
      serverDirectory: config.serverDirectory,
      protectedDirectories,
    })
  await requireCurrentTarget(config.dataDirectory)
  const fresh =
    !(await exists(path.join(config.dataDirectory, 'settings.json'))) &&
    !(await exists(path.join(config.dataDirectory, 'settings.json.bak')))

  await settings.load()
  const references = base
    ? await automaticReferences(settings, config, { base, protectedDirectories, fresh })
    : config

  await validateConfiguredPaths(references, protectedDirectories, base)
  await applyReferences(settings, references)
}
