import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { acquireDataDirectory } from '../data-directory-lock'
import { atomicWrite, rejectLinks } from '../infra/filesystem'
import { invariant } from '../utils/errors'
import { isDriveRoot, pathsOverlap } from '../utils/paths'
import { readSettingsText, settingsRevision } from './repository'
import { migrateSettings, storageSchema, type StoredData } from './schema'

function canonicalName(directory: string): string {
  const resolved = path.resolve(directory)

  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}

async function removeOwnedCopy(file: string, staged: string, text: string): Promise<void> {
  try {
    if ((await readSettingsText(file)) !== text) return
    const [targetStat, stagedStat] = await Promise.all([
      fs.stat(file, { bigint: true }),
      fs.stat(staged, { bigint: true }),
    ])

    if (targetStat.ino === stagedStat.ino && targetStat.dev === stagedStat.dev)
      await fs.unlink(file)
  } catch {
    // Never remove a replacement or externally edited destination during rollback.
  }
}

async function publishNew(
  file: string,
  text: string,
  verifySource: () => Promise<void>,
): Promise<void> {
  const staged = `${file}.${randomUUID()}.migration`
  let published = false

  try {
    await atomicWrite(staged, text)
    await verifySource()
    // Same-directory hard link publishes complete bytes without replacing an existing file.
    await fs.link(staged, file)
    published = true
    await verifySource()
    invariant(
      (await readSettingsText(file)) === text,
      'MIGRATION_VERIFY',
      'Copied settings failed verification.',
    )
  } catch (error) {
    if (published) await removeOwnedCopy(file, staged, text)
    throw error
  } finally {
    await fs.rm(staged, { force: true })
  }
}

interface CopyOptions {
  serverDirectory?: string
  protectedDirectories?: string[]
}

interface MigrationContext {
  sourceDirectory: string
  targetDirectory: string
  options: CopyOptions
}

function buildDocument(
  legacy: StoredData,
  original: string,
  context: MigrationContext,
): StoredData {
  const { sourceDirectory, targetDirectory, options } = context
  const directory = options.serverDirectory ?? legacy.directory
  const protectedDirectories = [
    sourceDirectory,
    targetDirectory,
    ...(options.protectedDirectories ?? []),
  ]

  invariant(
    !directory ||
      (!isDriveRoot(directory) &&
        !protectedDirectories.some((root) => pathsOverlap(directory, root))),
    'MIGRATION_UNSAFE_DIRECTORY',
    'An installation must be outside protected manager/system directories.',
  )

  return storageSchema.parse({
    ...legacy,
    backend: {
      ...legacy.backend,
      startServerOnLaunch: false,
      autoRestart: false,
      backupEnabled: false,
    },
    ui: { ...legacy.ui, launchAtLogin: false },
    config: { ...legacy.config, password: '' },
    directory,
    backupDirectory: null,
    secret: null,
    passwordRequired: true,
    migration: {
      source: path.resolve(sourceDirectory),
      revision: settingsRevision(original),
      completedAt: new Date().toISOString(),
    },
  })
}

async function readAndPublish(context: MigrationContext): Promise<boolean> {
  const sourceFile = path.join(context.sourceDirectory, 'settings.json')
  const original = await readSettingsText(sourceFile)

  invariant(original !== null, 'MIGRATION_SOURCE', 'Source settings are missing.')
  const migrated = buildDocument(migrateSettings(JSON.parse(original)), original, context)

  const verifySource = async (): Promise<void> => {
    invariant(
      settingsRevision(await readSettingsText(sourceFile)) === settingsRevision(original),
      'EXTERNAL_CHANGE',
      'Source settings changed during migration.',
    )
  }

  const text = JSON.stringify(migrated, null, 2)

  storageSchema.parse(JSON.parse(text))
  await publishNew(path.join(context.targetDirectory, 'settings.json'), text, verifySource)

  return true
}

export async function copySettings(
  sourceDirectory: string,
  targetDirectory: string,
  options: CopyOptions = {},
): Promise<boolean> {
  invariant(
    !pathsOverlap(sourceDirectory, targetDirectory),
    'MIGRATION_OVERLAP',
    'Source and destination data directories must be separate.',
  )
  const target = path.join(targetDirectory, 'settings.json')
  const current = await readSettingsText(target)

  if (current !== null) {
    const existing = migrateSettings(JSON.parse(current))

    invariant(
      existing.migration &&
        canonicalName(existing.migration.source) === canonicalName(sourceDirectory),
      'MIGRATION_DESTINATION_EXISTS',
      'Destination settings already exist; migration will not overwrite them.',
    )

    return false
  }

  invariant(
    (await readSettingsText(`${target}.bak`)) === null &&
      (await readSettingsText(path.join(targetDirectory, 'process.json'))) === null,
    'MIGRATION_DESTINATION_EXISTS',
    'Destination contains recovery or process data; migration will not replace an existing manager.',
  )
  await rejectLinks(sourceDirectory)
  invariant(
    (await fs.stat(sourceDirectory)).isDirectory(),
    'MIGRATION_SOURCE',
    'Migration source is not a directory.',
  )
  const lease = await acquireDataDirectory(sourceDirectory)

  try {
    return await readAndPublish({ sourceDirectory, targetDirectory, options })
  } finally {
    await lease.release()
  }
}
