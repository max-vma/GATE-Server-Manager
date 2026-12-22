import fs from 'node:fs/promises'
import path from 'node:path'

import type { InstallationInfo } from '../shared/types'
import { executable } from './abiotic'
import { diskFree, exists, rejectLinks, walk } from './infra'
import type { SettingsService } from './settings'

const MIB = 1024 ** 2
const SIZE_CACHE_TTL_MS = 300_000
const APP_MANIFEST = 'appmanifest_2857200.acf'
const BUILD_ID_PATTERN = /"buildid"\s+"(\d+)"/i

export class InstallationInspector {
  private cache?: { directory: string; time: number; size: number }

  constructor(
    private settings: SettingsService,
    private steamDirectory: string,
  ) {}

  reset(): void {
    this.cache = undefined
  }

  async inspect(): Promise<InstallationInfo> {
    const directory = this.settings.data.directory
    const installed = directory ? await exists(executable(directory)) : false
    let freeBytes: number | null = null
    let sizeBytes: number | null = null
    let buildId: string | null = null

    if (directory && (await exists(directory))) {
      const usage = await this.directoryUsage(directory)

      freeBytes = usage.freeBytes
      sizeBytes = usage.sizeBytes
      buildId = await this.readBuildId(directory)
    }

    return {
      directory,
      installed,
      steamcmd: await exists(path.join(this.steamDirectory, 'steamcmd.exe')),
      freeBytes,
      sizeBytes,
      buildId,
      updatedAt: this.settings.data.updatedAt,
    }
  }

  private async directoryUsage(
    directory: string,
  ): Promise<{ freeBytes: number; sizeBytes: number }> {
    const freeBytes = await diskFree(directory)
    const now = Date.now()
    let cache = this.cache

    if (!cache || cache.directory !== directory || now - cache.time > SIZE_CACHE_TTL_MS) {
      const files = await walk(directory)

      cache = {
        directory,
        time: now,
        size: files.reduce((sum: number, file: { size: number }) => sum + file.size, 0),
      }
      this.cache = cache
    }

    return { freeBytes, sizeBytes: cache.size }
  }

  private async readBuildId(directory: string): Promise<string | null> {
    const candidates = [
      path.join(directory, 'steamapps', APP_MANIFEST),
      path.join(this.steamDirectory, 'steamapps', APP_MANIFEST),
    ]

    for (const candidate of candidates) {
      if (!(await exists(candidate))) continue
      await rejectLinks(candidate)
      if ((await fs.stat(candidate)).size >= MIB) continue

      const text = await fs.readFile(candidate, 'utf8')
      const buildId = text.match(BUILD_ID_PATTERN)?.[1]

      if (buildId) return buildId
    }

    return null
  }
}
