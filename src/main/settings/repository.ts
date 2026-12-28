import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { atomicWrite, rejectLinks } from '../infra/filesystem'
import { AppError, invariant } from '../utils/errors'
import { defaultStoredData, migrateSettings, type StoredData } from './schema'

export function settingsRevision(text: string | null): string {
  return createHash('sha256')
    .update(text === null ? 'missing:' : `file:${text}`)
    .digest('hex')
}

export async function readSettingsText(file: string): Promise<string | null> {
  await rejectLinks(file)

  try {
    const handle = await fs.open(file, 'r')

    try {
      invariant(
        (await handle.stat()).size <= 1024 ** 2,
        'SETTINGS_SIZE',
        'Settings file exceeds 1 MiB.',
      )

      return await handle.readFile('utf8')
    } finally {
      await handle.close()
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

export class SettingsRepository {
  recovered = false

  private revision = settingsRevision(null)

  private blocked = false

  private file: string

  constructor(root: string) {
    this.file = path.join(root, 'settings.json')
  }

  async load(): Promise<StoredData> {
    this.recovered = false
    this.blocked = false
    const text = await readSettingsText(this.file)

    this.revision = settingsRevision(text)
    if (text === null) return this.recover(true)

    try {
      return migrateSettings(JSON.parse(text))
    } catch (error) {
      if (error instanceof AppError && error.code === 'SETTINGS_VERSION') throw error
      this.recovered = true
      await fs.copyFile(
        this.file,
        `${this.file}.corrupt-${randomUUID()}`,
        fs.constants.COPYFILE_EXCL,
      )

      return this.recover(false)
    }
  }

  private async recover(allowDefaults: boolean): Promise<StoredData> {
    const backup = await readSettingsText(`${this.file}.bak`)

    if (backup === null && allowDefaults) return defaultStoredData()
    this.recovered = true

    try {
      if (backup !== null) return { ...migrateSettings(JSON.parse(backup)), passwordRequired: true }
    } catch (error) {
      if (error instanceof AppError && error.code === 'SETTINGS_VERSION') throw error
    }

    this.blocked = true

    return { ...defaultStoredData(), passwordRequired: true }
  }

  async save(next: StoredData): Promise<void> {
    const current = await readSettingsText(this.file)

    invariant(
      !this.blocked,
      'SETTINGS_CORRUPT',
      'No valid settings backup is available. Preserve and repair the settings file before writing.',
    )
    invariant(
      settingsRevision(current) === this.revision,
      'EXTERNAL_CHANGE',
      'Settings changed outside the manager; reload before saving.',
    )

    if (current !== null && !this.recovered) {
      const backup = migrateSettings(JSON.parse(current))

      await atomicWrite(`${this.file}.bak`, JSON.stringify(backup, null, 2))
    }

    invariant(
      settingsRevision(await readSettingsText(this.file)) === this.revision,
      'EXTERNAL_CHANGE',
      'Settings changed while saving.',
    )
    const text = JSON.stringify(next, null, 2)

    await atomicWrite(this.file, text)
    this.revision = settingsRevision(text)
    this.recovered = false
  }
}
