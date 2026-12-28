import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

import { z } from 'zod'

import { exists, rejectLinks } from '../../main/infra/filesystem'
import { invariant } from '../../main/utils/errors'

const deriveKey = promisify(scrypt)
const credentialsSchema = z
  .object({
    version: z.literal(1),
    salt: z.string().regex(/^[a-f0-9]{32}$/),
    hash: z.string().regex(/^[a-f0-9]{128}$/),
  })
  .strict()

export function randomToken(): string {
  return randomBytes(32).toString('hex')
}

export function equalToken(left: string, right: string): boolean {
  const a = Buffer.from(left)
  const b = Buffer.from(right)

  return a.length === b.length && timingSafeEqual(a, b)
}

export class AuthStore {
  private credentials?: z.infer<typeof credentialsSchema>

  private setupToken = ''

  private settingUp = false

  constructor(private directory: string) {}

  get configured(): boolean {
    return Boolean(this.credentials)
  }

  get identity(): string {
    return createHash('sha256')
      .update(JSON.stringify(this.credentials ?? null))
      .digest('hex')
  }

  async initialize(): Promise<void> {
    const file = path.join(this.directory, 'admin.json')
    const tokenFile = path.join(this.directory, 'admin-setup-token')

    await rejectLinks(file)
    await rejectLinks(tokenFile)

    if (await exists(file)) {
      invariant((await fs.stat(file)).size < 4096, 'AUTH_STORAGE', 'Invalid credential file.')
      this.credentials = credentialsSchema.parse(JSON.parse(await fs.readFile(file, 'utf8')))

      return
    }

    // Rotate an unused setup token on every restart. Never print it or put it in a URL.
    this.setupToken = randomToken()
    await fs.writeFile(tokenFile, this.setupToken, { mode: 0o600 })
  }

  async setup(token: string, password: string): Promise<void> {
    invariant(equalToken(token, this.setupToken), 'UNAUTHORIZED', 'Authentication failed.')
    await this.setupLocal(password)
  }

  // Only the authenticated private launcher channel may call this without the file token.
  async setupLocal(password: string): Promise<void> {
    invariant(
      !this.configured && !this.settingUp && password.length >= 12 && password.length <= 256,
      'UNAUTHORIZED',
      'Authentication failed.',
    )
    this.settingUp = true

    try {
      const salt = randomBytes(16).toString('hex')
      const hash = (await deriveKey(password, salt, 64)) as Buffer
      const credentials = { version: 1 as const, salt, hash: hash.toString('hex') }

      await fs.writeFile(path.join(this.directory, 'admin.json'), JSON.stringify(credentials), {
        flag: 'wx',
        mode: 0o600,
      })
      this.credentials = credentials
      this.setupToken = ''
      await fs.unlink(path.join(this.directory, 'admin-setup-token'))
    } finally {
      this.settingUp = false
    }
  }

  async verify(password: string): Promise<boolean> {
    const credentials = this.credentials

    if (!credentials) {
      return false
    }

    const hash = (await deriveKey(password, credentials.salt, 64)) as Buffer

    return timingSafeEqual(hash, Buffer.from(credentials.hash, 'hex'))
  }
}
