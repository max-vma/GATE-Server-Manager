import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import { createServer } from 'node:net'

import { rejectLinks } from './infra/filesystem'
import { invariant } from './utils/errors'

export interface DataDirectoryLease {
  release(): Promise<void>
}

export async function acquireDataDirectory(directory: string): Promise<DataDirectoryLease> {
  invariant(
    process.platform === 'win32',
    'PLATFORM_UNSUPPORTED',
    'This runtime currently supports Windows only.',
  )
  await rejectLinks(directory)
  await fs.mkdir(directory, { recursive: true })
  const canonical = (await fs.realpath(directory)).toLowerCase()
  const name = createHash('sha256').update(canonical).digest('hex')
  const server = createServer((socket) => socket.destroy())

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject)
      server.listen({ path: `\\\\.\\pipe\\gate-backend-${name}`, exclusive: true }, () => {
        server.removeListener('error', reject)
        resolve()
      })
    })
  } catch {
    server.close(() => {})
    invariant(
      false,
      'DATA_DIRECTORY_BUSY',
      'Another manager owns this data directory, or its ownership guard is unavailable.',
    )
  }

  let release: Promise<void> | undefined

  return {
    release: async () => {
      release ??= new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      )
      await release
    },
  }
}
