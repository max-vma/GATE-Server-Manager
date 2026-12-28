import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { cleanStaging, STAGE_MARKER, STAGE_MARKER_FILE } from '../src/backend/http/staging-cleanup'
import { temporaryDirectory } from './fixtures/temporary-directory'

let root: string
beforeEach(async () => {
  root = await temporaryDirectory('gate-stage-clean-')
})
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true })
})

describe('owned crash staging cleanup', () => {
  it('removes only marked runs containing recognized generated artifacts', async () => {
    const run = path.join(root, randomUUID())
    await fs.mkdir(run)
    await fs.writeFile(path.join(run, STAGE_MARKER_FILE), STAGE_MARKER)
    await fs.writeFile(path.join(run, `${randomUUID()}.zip`), 'fixture')
    await fs.writeFile(
      path.join(run, `${randomUUID()}.zip.${randomUUID()}.partial`),
      'fixture partial',
    )
    await cleanStaging(root)
    expect(await fs.readdir(root)).toEqual([])
  })

  it('preserves unknown files and directories even when they resemble a staging run', async () => {
    const marked = path.join(root, randomUUID())
    const unmarked = path.join(root, randomUUID())
    await fs.mkdir(marked)
    await fs.mkdir(unmarked)
    await fs.writeFile(path.join(marked, STAGE_MARKER_FILE), STAGE_MARKER)
    await fs.writeFile(path.join(marked, 'valuable.txt'), 'preserve')
    await fs.writeFile(path.join(unmarked, `${randomUUID()}.zip`), 'preserve unmarked')
    await cleanStaging(root)
    expect((await fs.readdir(root)).sort()).toEqual(
      [path.basename(marked), path.basename(unmarked)].sort(),
    )
    expect(await fs.readFile(path.join(marked, 'valuable.txt'), 'utf8')).toBe('preserve')
  })
})
