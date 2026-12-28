import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { z } from 'zod'

import { rejectLinks } from '../../main/infra/filesystem'
import { invariant } from '../../main/utils/errors'
import { randomToken } from './auth-store'

export const REMEMBER_SECONDS = 30 * 24 * 3600
const tokenPattern = /^[a-f0-9]{64}$/
const deviceSchema = z
  .object({
    version: z.literal(1),
    expires: z.number().int().positive(),
    origin: z.string(),
    credentials: z.string().regex(tokenPattern),
  })
  .strict()

function deviceId(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

// Each token is an immutable, independently revocable record. Never persist its bearer value.
export class RememberedDevices {
  private readonly directory: string

  private revocations = 0

  get revision(): number {
    return this.revocations
  }

  constructor(
    directory: string,
    private origin: string,
    private credentials: () => string,
  ) {
    this.directory = path.join(directory, 'remembered-devices')
  }

  async create(): Promise<{ token: string; id: string }> {
    await rejectLinks(this.directory)
    await fs.mkdir(this.directory, { recursive: true })
    const files = await fs.readdir(this.directory)

    invariant(files.length < 64, 'RATE_LIMIT', 'Remembered device limit reached.')
    let count = 0

    for (const file of files) {
      if (!/^[a-f0-9]{64}\.json$/.test(file)) {
        continue
      }

      const record = await this.read(file.slice(0, 64))

      if (record && !this.matches(record)) {
        await fs.unlink(path.join(this.directory, file))
      } else {
        count++
      }
    }

    invariant(count < 32, 'RATE_LIMIT', 'Remembered device limit reached.')
    const token = randomToken()
    const id = deviceId(token)

    await fs.writeFile(
      path.join(this.directory, `${id}.json`),
      JSON.stringify({
        version: 1,
        expires: Date.now() + REMEMBER_SECONDS * 1000,
        origin: this.origin,
        credentials: this.credentials(),
      }),
      { flag: 'wx', mode: 0o600 },
    )

    return { token, id }
  }

  async verify(token: string | undefined): Promise<string | undefined> {
    if (!token || !tokenPattern.test(token)) {
      return undefined
    }

    const id = deviceId(token)
    const revision = this.revision
    const record = await this.read(id)

    return revision === this.revision && record && this.matches(record) ? id : undefined
  }

  async remove(token: string | undefined): Promise<string | undefined> {
    if (!token || !tokenPattern.test(token)) {
      return undefined
    }

    const id = deviceId(token)

    await this.removeId(id)

    return id
  }

  async removeId(id: string): Promise<void> {
    invariant(tokenPattern.test(id), 'AUTH_STORAGE', 'Invalid device identifier.')
    const file = path.join(this.directory, `${id}.json`)

    this.revocations++

    try {
      await rejectLinks(file)
      await fs.rm(file, { force: true })
    } finally {
      this.revocations++
    }
  }

  private matches(record: z.infer<typeof deviceSchema>): boolean {
    return (
      record.expires > Date.now() &&
      record.origin === this.origin &&
      record.credentials === this.credentials()
    )
  }

  private async read(id: string): Promise<z.infer<typeof deviceSchema> | undefined> {
    const file = path.join(this.directory, `${id}.json`)

    await rejectLinks(file)

    try {
      invariant((await fs.stat(file)).size <= 4096, 'AUTH_STORAGE', 'Invalid device record.')
      const result = deviceSchema.safeParse(JSON.parse(await fs.readFile(file, 'utf8')))

      return result.success ? result.data : undefined
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' || error instanceof SyntaxError) {
        return undefined
      }

      throw error
    }
  }
}
