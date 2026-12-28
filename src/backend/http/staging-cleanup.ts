import fs from 'node:fs/promises'
import path from 'node:path'

import { rejectLinks } from '../../main/infra/filesystem'

export const STAGE_MARKER = 'GATE HTTP staging v1\n'
export const STAGE_MARKER_FILE = '.gate-stage'
const UUID = '[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}'
const ownedRun = new RegExp(`^${UUID}$`)
const ownedFile = new RegExp(`^${UUID}\\.(ini|zip|txt)(\\.${UUID}\\.(tmp|partial))?$`)

// Called only after the host owns the data-directory lease. Unknown files are never removed.
export async function cleanStaging(directory: string): Promise<void> {
  for (const entry of await fs.readdir(directory, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink() || !ownedRun.test(entry.name)) {
      continue
    }

    await cleanOwnedRun(path.join(directory, entry.name))
  }
}

export async function cleanOwnedRun(run: string): Promise<void> {
  const files = await fs.readdir(run, { withFileTypes: true })
  const marker = files.find((file) => file.name === STAGE_MARKER_FILE)

  if (
    !ownedRun.test(path.basename(run)) ||
    !marker?.isFile() ||
    files.some(
      (file) =>
        !file.isFile() ||
        file.isSymbolicLink() ||
        (file.name !== STAGE_MARKER_FILE && !ownedFile.test(file.name)),
    )
  ) {
    return
  }

  const markerPath = path.join(run, STAGE_MARKER_FILE)

  await rejectLinks(markerPath)

  if (
    (await fs.stat(markerPath)).size !== Buffer.byteLength(STAGE_MARKER) ||
    (await fs.readFile(markerPath, 'utf8')) !== STAGE_MARKER
  ) {
    return
  }

  await fs.rm(run, { recursive: true })
}
