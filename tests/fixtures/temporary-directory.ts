import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

export async function temporaryDirectory(prefix: string): Promise<string> {
  const root = path.join(os.tmpdir(), 'opencode')

  await fs.mkdir(root, { recursive: true })

  return fs.mkdtemp(path.join(root, prefix))
}
