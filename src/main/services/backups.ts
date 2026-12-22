import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { type BackupManifest, backupManifestSchema } from '../../shared/schemas'
import type { BackupInfo } from '../../shared/types'
import { abiotic } from '../games/abiotic-factor/adapter'
import { invariant } from '../utils/errors'
import { createArchive, extractArchive } from './archives'
import { atomicWrite, diskFree, exists, rejectLinks, walk } from './filesystem'
import type { SettingsService } from './settings'

export class BackupService {
  constructor(
    private settings: SettingsService,
    private version: string,
    private requireStopped: () => void,
  ) {}

  private get saved(): string {
    invariant(this.settings.data.directory, 'NO_DIRECTORY', 'Папка сервера не выбрана.')

    return abiotic.saved(this.settings.data.directory)
  }

  archive(id: string): string {
    return path.join(this.settings.backupRoot, `${backupManifestSchema.shape.id.parse(id)}.zip`)
  }

  async list(): Promise<BackupInfo[]> {
    const dir = this.settings.backupRoot

    await rejectLinks(dir)
    if (!(await exists(dir))) return []
    const result: BackupInfo[] = []

    for (const name of await fs.readdir(dir)) {
      if (!/^[a-f0-9-]{36}\.json$/i.test(name)) continue

      try {
        const file = path.join(dir, name)

        await rejectLinks(file)
        if ((await fs.stat(file)).size > 65536) continue
        const manifest = backupManifestSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')))

        if (`${manifest.id}.json` !== name) continue
        await rejectLinks(this.archive(manifest.id))
        result.push({ ...manifest, archiveSize: (await fs.stat(this.archive(manifest.id))).size })
      } catch {
        /* Invalid sidecars are ignored; archives are never silently deleted. */
      }
    }

    return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }

  async create(reason: BackupManifest['reason'], prune = true): Promise<BackupInfo> {
    this.requireStopped()
    invariant(
      await exists(this.saved),
      'NO_SAVES',
      'Сохранения ещё не созданы. Запустите сервер и создайте мир.',
    )
    const directory = this.settings.backupRoot

    await rejectLinks(directory)
    await fs.mkdir(directory, { recursive: true })
    const files = await walk(this.saved)
    const size = files.reduce((sum, file) => sum + file.size, 0)

    invariant(
      (await diskFree(directory)) > size * 2 + 64 * 1024 ** 2,
      'DISK_FULL',
      'Недостаточно места для резервной копии и её проверки.',
    )
    const id = randomUUID()
    const manifest: BackupManifest = {
      id,
      createdAt: new Date().toISOString(),
      serverName: this.settings.data.config.name,
      worldName: this.settings.data.config.world,
      applicationVersion: this.version,
      reason,
      size,
    }
    const temp = `${this.archive(id)}.partial`
    const verify = path.join(directory, `.verify-${id}`)

    try {
      await createArchive(this.saved, temp, manifest)
      await extractArchive(temp, verify, Math.max(size + 65536, 1024 ** 2))
      const checked = backupManifestSchema.parse(
        JSON.parse(await fs.readFile(path.join(verify, 'manifest.json'), 'utf8')),
      )

      invariant(checked.id === id, 'BACKUP_INVALID', 'Проверка manifest.json не пройдена.')
      await fs.rename(temp, this.archive(id))
      await atomicWrite(path.join(directory, `${id}.json`), JSON.stringify(manifest, null, 2))
      if (prune) await this.prune()

      return { ...manifest, archiveSize: (await fs.stat(this.archive(id))).size }
    } finally {
      await fs.rm(temp, { force: true })
      await fs.rm(verify, { recursive: true, force: true })
    }
  }

  async restore(id: string): Promise<void> {
    this.requireStopped()
    const archive = this.archive(id)

    await rejectLinks(archive)
    invariant(await exists(archive), 'BACKUP_MISSING', 'Архив резервной копии не найден.')
    const parent = path.dirname(this.saved)
    const staging = path.join(parent, `.gate-restore-${randomUUID()}`)
    const old = path.join(parent, `.gate-previous-${randomUUID()}`)

    await rejectLinks(parent)

    try {
      await extractArchive(
        archive,
        staging,
        Math.min(20 * 1024 ** 3, Math.max(0, (await diskFree(parent)) - 64 * 1024 ** 2)),
      )
      const manifestFile = path.join(staging, 'manifest.json')

      invariant(
        (await fs.stat(manifestFile)).size < 65536,
        'BACKUP_INVALID',
        'Manifest слишком велик.',
      )
      const manifest = backupManifestSchema.parse(
        JSON.parse(await fs.readFile(manifestFile, 'utf8')),
      )

      invariant(
        manifest.id === id && (await exists(path.join(staging, 'Saved'))),
        'BACKUP_INVALID',
        'Архив не содержит ожидаемые данные Saved.',
      )
      const actual = (await walk(path.join(staging, 'Saved'))).reduce(
        (sum, file) => sum + file.size,
        0,
      )

      invariant(
        actual === manifest.size,
        'BACKUP_INVALID',
        'Размер данных не совпадает с manifest.json.',
      )
      const hadSaved = await exists(this.saved)

      if (hadSaved) {
        await this.create('restore', false)
        await fs.rename(this.saved, old)
      }

      try {
        await fs.rename(path.join(staging, 'Saved'), this.saved)
      } catch (error) {
        if (hadSaved) await fs.rename(old, this.saved)
        throw error
      }

      await fs.rm(old, { recursive: true, force: true })
    } finally {
      await fs.rm(staging, { recursive: true, force: true })
    }
  }

  async delete(id: string): Promise<void> {
    const archive = this.archive(id)

    await rejectLinks(archive)
    await fs.rm(archive, { force: true })
    await fs.rm(path.join(this.settings.backupRoot, `${id}.json`), { force: true })
  }

  private async prune(): Promise<void> {
    const copies = await this.list()

    for (const copy of copies.slice(this.settings.data.settings.backupRetention))
      await this.delete(copy.id)
  }
}
