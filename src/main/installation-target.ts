import fs from 'node:fs/promises'
import path from 'node:path'

import { executable } from './abiotic'
import { exists, rejectLinks } from './infra/filesystem'
import { invariant } from './utils/errors'

const MARKER = '.gate-installation.json'
const CONTENT = '{"schemaVersion":1,"owner":"gate-installation"}\n'

export async function inspectInstallationTarget(directory: string): Promise<void> {
  await rejectLinks(directory)
  await rejectLinks(executable(directory))
  if (await exists(executable(directory))) return
  const entries = await fs.readdir(directory)

  if (!entries.length) return
  const marker = path.join(directory, MARKER)

  await rejectLinks(marker)
  invariant(
    (await exists(marker)) &&
      (await fs.stat(marker)).size === Buffer.byteLength(CONTENT) &&
      (await fs.readFile(marker, 'utf8')) === CONTENT,
    'INSTALL_DIRECTORY_NOT_EMPTY',
    'Installation requires an empty directory, an existing server, or a GATE installation retry.',
  )
}

export async function prepareInstallationTarget(directory: string): Promise<void> {
  await inspectInstallationTarget(directory)
  const marker = path.join(directory, MARKER)

  await rejectLinks(marker)
  if (await exists(marker)) return
  await fs.writeFile(marker, CONTENT, { flag: 'wx' })
}
