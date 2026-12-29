import fs from 'node:fs/promises'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { acquireLinuxDataDirectory } from '../src/main/data-directory-lock'
import { temporaryDirectory } from './fixtures/temporary-directory'

describe('Linux data-directory lock', () => {
  it('rejects a second owner and releases for a later runtime', async () => {
    const root = await temporaryDirectory('gate-linux-lock-')
    const directory = path.join(root, 'data')

    await fs.mkdir(directory)

    try {
      const first = await acquireLinuxDataDirectory(directory)

      await expect(acquireLinuxDataDirectory(directory)).rejects.toMatchObject({
        code: 'DATA_DIRECTORY_BUSY',
      })
      await first.release()

      const second = await acquireLinuxDataDirectory(directory)

      await second.release()
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('makes release idempotent', async () => {
    const root = await temporaryDirectory('gate-linux-lock-')
    const directory = path.join(root, 'data')

    await fs.mkdir(directory)

    try {
      const lease = await acquireLinuxDataDirectory(directory)

      await lease.release()
      await expect(lease.release()).resolves.toBeUndefined()
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})
