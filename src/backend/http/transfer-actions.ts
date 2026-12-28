import fs from 'node:fs/promises'

import { z } from 'zod'

import type { Application } from '../../main/application'
import { copyArchive } from '../../main/infra/archives'
import { atomicWrite, rejectLinks } from '../../main/infra/filesystem'
import { worldId } from '../../shared/schemas'

export const transferKind = z.enum(['sandbox', 'worlds', 'backups', 'logs'])
export type TransferKind = z.infer<typeof transferKind>
export const exportSchema = z
  .object({ requestId: z.string().uuid(), id: z.string().max(80).optional() })
  .strict()

export async function importTransfer(core: Application, kind: TransferKind, file: string) {
  if (kind === 'sandbox') {
    return core.configuration.importSandbox(await fs.readFile(file, 'utf8'))
  }

  await core.worlds.import(file)
}

export async function exportTransfer(
  core: Application,
  kind: TransferKind,
  file: string,
  id?: string,
): Promise<void> {
  switch (kind) {
    case 'worlds':
      await core.worlds.export(worldId.parse(id), file)
      break

    case 'backups': {
      const source = core.backups.archive(z.string().uuid().parse(id))

      await rejectLinks(source)
      await copyArchive(source, file)
      break
    }

    case 'sandbox':
      await atomicWrite(file, (await core.configuration.getSandbox()).source)
      break
    case 'logs':
      await atomicWrite(
        file,
        core.logs.lines.map((line) => `${line.time} [${line.level}] ${line.text}`).join('\n'),
      )
      break
  }
}
