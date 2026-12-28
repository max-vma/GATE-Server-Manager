import fs from 'node:fs/promises'

import type { DirectorySelection } from '../shared/types'
import { executable } from './abiotic'
import type { DesktopActions } from './commands/desktop-actions'
import { diskFree, exists, rejectLinks, writable } from './infra'
import type { ServerProcessService } from './server'
import type { SettingsService } from './settings'
import { invariant } from './utils/errors'
import { isDriveRoot, pathsOverlap } from './utils/paths'

interface DirectoryDependencies {
  settings: SettingsService
  server: ServerProcessService
  desktop: DesktopActions
  protectedDirectories: string[]
  invalidate: () => void
}

export class ApplicationDirectories {
  constructor(private deps: DirectoryDependencies) {}

  async select(existing: boolean): Promise<DirectorySelection | null> {
    const { settings, server, desktop } = this.deps

    server.requireStopped()
    const directory = await desktop.pickDirectory(
      existing ? 'Existing Abiotic Factor server directory' : 'Server installation directory',
    )

    if (!directory) return null
    this.check(directory)
    await rejectLinks(directory)
    await writable(directory)
    const entries = (await fs.readdir(directory)).length
    const existingServer = await exists(executable(directory))

    invariant(!existing || existingServer, 'EXE_MISSING', 'Select an existing server installation.')
    if (entries && !existingServer && !(await desktop.confirmNonEmptyDirectory())) return null
    await server.ensureStopped()
    const freeBytes = await diskFree(directory)

    invariant(
      freeBytes > 512 * 1024 ** 2,
      'DISK_FULL',
      'Not enough free space in selected directory.',
    )
    await settings.commit({
      ...settings.data,
      directory,
      passwordRequired: settings.data.passwordRequired || (existingServer && !settings.data.secret),
    })
    this.deps.invalidate()
    await server.initialize()

    return { directory, entries, existingServer, freeBytes }
  }

  check(directory: string): void {
    const { settings, protectedDirectories } = this.deps

    invariant(!isDriveRoot(directory), 'UNSAFE_DIRECTORY', 'Select a folder, not a drive root.')

    for (const root of [...protectedDirectories, settings.root]) {
      invariant(
        !pathsOverlap(directory, root),
        'UNSAFE_DIRECTORY',
        'Select a directory outside protected folders.',
      )
    }

    invariant(
      !pathsOverlap(directory, settings.backupRoot),
      'UNSAFE_DIRECTORY',
      'Server and backups must be stored separately.',
    )
  }

  async chooseBackups(): Promise<string | null> {
    const { settings, desktop } = this.deps
    const folder = await desktop.pickDirectory('Backup directory')

    if (!folder) return null
    await rejectLinks(folder)
    await writable(folder)
    invariant(!isDriveRoot(folder), 'UNSAFE_DIRECTORY', 'Select a folder.')
    invariant(
      !settings.data.directory || !pathsOverlap(folder, settings.data.directory),
      'NESTED_BACKUPS',
      'Backup directory must be outside server directory.',
    )
    await settings.commit({ ...settings.data, backupDirectory: folder })

    return folder
  }

  async open(directory: string): Promise<void> {
    await rejectLinks(directory)
    invariant(await exists(directory), 'DIRECTORY_MISSING', 'Directory not found.')
    await this.deps.desktop.openDirectory(directory)
  }
}
