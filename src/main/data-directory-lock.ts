import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import { createServer } from 'node:net'
import path from 'node:path'

import * as fileLock from 'proper-lockfile'

import { rejectLinks } from './infra/filesystem'
import { resolveBackendPlatform } from './platform'
import { invariant } from './utils/errors'

export interface DataDirectoryLease {
  release(): Promise<void>
}

export async function acquireDataDirectory(directory: string): Promise<DataDirectoryLease> {
  const platform = resolveBackendPlatform(process.platform)

  await rejectLinks(directory)
  await fs.mkdir(directory, { recursive: true })
  const canonical = await fs.realpath(directory)

  if (platform === 'linux') return acquireLinuxDataDirectory(canonical)

  return acquireWindowsDataDirectory(canonical)
}

export async function acquireLinuxDataDirectory(directory: string): Promise<DataDirectoryLease> {
  let release: (() => Promise<void>) | undefined

  try {
    release = await fileLock.lock(directory, {
      lockfilePath: path.join(directory, '.gate-backend-lock'),
      stale: 60_000,
      update: 10_000,
      retries: 0,
      realpath: true,
    })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ELOCKED') throw error
    invariant(
      false,
      'DATA_DIRECTORY_BUSY',
      'Another manager owns this data directory, or its ownership guard is unavailable.',
    )
  }

  return {
    release: async () => {
      await release?.()
      release = undefined
    },
  }
}

async function acquireWindowsDataDirectory(directory: string): Promise<DataDirectoryLease> {
  const canonical = directory.toLowerCase()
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
