import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { worldId } from '../../shared/server/config'
import type { WorldInfo } from '../../shared/types'
import { worlds } from '../abiotic'
import { createArchive, extractArchive } from '../infra/archives'
import { diskFree, exists, inside, rejectLinks, walk } from '../infra/filesystem'
import { invariant } from '../utils/errors'

export class WorldsService {
  constructor(
    private root: () => string,
    private active: () => string,
    private requireStopped: () => void,
    private backup: () => Promise<unknown>,
  ) {}

  private get directory(): string {
    return worlds(this.root())
  }

  resolve(id: string): string {
    return inside(this.directory, worldId.parse(id))
  }

  async list(): Promise<WorldInfo[]> {
    if (!(await exists(this.directory))) return []
    await rejectLinks(this.directory)
    const result: WorldInfo[] = []

    for (const item of await fs.readdir(this.directory, { withFileTypes: true })) {
      if (!item.isDirectory() || item.isSymbolicLink() || !worldId.safeParse(item.name).success)
        continue
      const files = await walk(this.resolve(item.name))

      result.push({
        id: item.name,
        size: files.reduce((sum: number, f: { size: number }) => sum + f.size, 0),
        modifiedAt: new Date(
          Math.max((await fs.stat(this.resolve(item.name))).mtimeMs, ...files.map((f) => f.mtime)),
        ).toISOString(),
        active: item.name === this.active(),
      })
    }

    return result
  }

  async export(id: string, destination: string): Promise<void> {
    this.requireStopped()
    const root = this.resolve(id)

    invariant(await exists(root), 'WORLD_MISSING', 'World not found.')
    const temp = `${destination}.${randomUUID()}.partial`

    try {
      await createArchive(root, temp)
      await fs.rename(temp, destination)
    } finally {
      await fs.rm(temp, { force: true })
    }
  }

  async import(archive: string): Promise<void> {
    this.requireStopped()
    await rejectLinks(this.directory)
    await fs.mkdir(this.directory, { recursive: true })
    const name =
      path
        .basename(archive, path.extname(archive))
        .replace(/[^\p{L}\p{N}_ -]/gu, '_')
        .slice(0, 60)
        .trim() || 'Imported'
    const id = worldId.parse(`${name}-${Date.now().toString().slice(-6)}`)
    const target = this.resolve(id)

    invariant(!(await exists(target)), 'WORLD_EXISTS', 'World with this name already exists.')
    const temp = path.join(this.directory, `.import-${randomUUID()}`)

    try {
      await extractArchive(
        archive,
        temp,
        Math.min(10 * 1024 ** 3, Math.max(0, (await diskFree(this.directory)) - 64 * 1024 ** 2)),
      )
      let content = temp
      const entries = await fs.readdir(temp, { withFileTypes: true })

      if (entries.length === 1 && entries[0].isDirectory())
        content = path.join(temp, entries[0].name)
      const files = await walk(content)

      invariant(
        files.some((f) => f.relative.toLowerCase().endsWith('.sav')),
        'WORLD_INVALID',
        'No .sav files found in archive. Select ZIP of a single Steam world.',
      )
      await fs.rename(content, target)
    } finally {
      await fs.rm(temp, { recursive: true, force: true })
    }
  }

  async copy(id: string): Promise<void> {
    this.requireStopped()
    const source = this.resolve(id)
    const target = this.resolve(
      worldId.parse(`${id.slice(0, 55)}-copy-${Date.now().toString().slice(-6)}`),
    )

    await walk(source)
    invariant(
      (await exists(source)) && !(await exists(target)),
      'WORLD_MISSING',
      'World not found or target directory already exists.',
    )
    await fs.cp(source, target, { recursive: true, errorOnExist: true, force: false })
  }

  async delete(id: string): Promise<void> {
    this.requireStopped()
    invariant(
      id !== this.active(),
      'ACTIVE_WORLD',
      'Select a different active world in server settings first.',
    )
    const target = this.resolve(id)

    await rejectLinks(target)
    invariant(await exists(target), 'WORLD_MISSING', 'World not found.')
    await this.backup()
    await fs.rm(target, { recursive: true })
  }
}
