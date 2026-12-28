import { timingSafeEqual } from 'node:crypto'
import type { Readable, Writable } from 'node:stream'

import { z } from 'zod'

const secret = z.string().regex(/^[a-f0-9]{64}$/)
const messageSchema = z.union([
  z.object({ type: z.enum(['initialize', 'shutdown']), token: secret }).strict(),
  z
    .object({
      type: z.literal('setup-admin'),
      token: secret,
      password: z.string().min(12).max(256),
    })
    .strict(),
])

interface LauncherChannelOptions {
  input: Readable
  output: Writable
  shutdown: () => void
}

// Only enabled by the native launcher. Anonymous redirected handles are not an HTTP API.
export class LauncherChannel {
  private token?: string

  private buffer = ''

  private closed = false

  private setup?: (password: string) => Promise<void>

  private settingUp = false

  private readonly timeout: ReturnType<typeof setTimeout>

  private initialize?: (value: boolean) => void

  private readonly initialized = new Promise<boolean>((resolve) => {
    this.initialize = resolve
  })

  constructor(private readonly options: LauncherChannelOptions) {
    this.timeout = setTimeout(() => this.close(), 10_000)
    options.input.setEncoding('utf8')
    options.input.on('data', (chunk: string) => this.receive(chunk))
    options.input.once('end', () => this.close())
    options.input.once('error', () => this.close())
    options.output.on('error', () => this.close())
  }

  async ready(
    details: { origin: string; instance: string; dataDirectory: string; adminConfigured?: boolean },
    setup?: (password: string) => Promise<void>,
  ): Promise<void> {
    if (!(await this.initialized) || !this.token || this.closed) {
      throw new Error('Launcher channel is not initialized.')
    }

    this.setup = setup
    this.options.output.write(
      `${JSON.stringify({ type: 'ready', token: this.token, ...details })}\n`,
    )
  }

  private receive(chunk: string): void {
    if (this.closed) {
      return
    }

    this.buffer += chunk

    if (Buffer.byteLength(this.buffer) > 4096) {
      this.close()

      return
    }

    let newline = this.buffer.indexOf('\n')

    while (newline !== -1) {
      if (!this.message(this.buffer.slice(0, newline))) {
        return
      }

      this.buffer = this.buffer.slice(newline + 1)
      newline = this.buffer.indexOf('\n')
    }
  }

  private message(line: string): boolean {
    try {
      const message = messageSchema.parse(JSON.parse(line))

      if (!this.token && message.type === 'initialize') {
        this.token = message.token
        clearTimeout(this.timeout)
        this.initialize?.(true)

        return true
      }

      if (this.token && timingSafeEqual(Buffer.from(this.token), Buffer.from(message.token))) {
        if (message.type === 'shutdown') {
          this.close()

          return false
        }

        if (message.type === 'setup-admin' && this.setup && !this.settingUp) {
          this.configure(message.password)

          return true
        }
      }
    } catch {
      // No input or secret is reflected into diagnostics.
    }

    this.close()

    return false
  }

  private configure(password: string): void {
    this.settingUp = true
    void this.setup?.(password)
      .then(
        () => this.configured(true),
        () => this.configured(false),
      )
      .finally(() => {
        this.settingUp = false
      })
      .catch(() => this.close())
  }

  private configured(ok: boolean): void {
    if (!this.closed) {
      this.options.output.write(
        `${JSON.stringify({ type: 'admin-configured', token: this.token, ok })}\n`,
      )
    }
  }

  private close(): void {
    if (this.closed) {
      return
    }

    this.closed = true
    this.initialize?.(false)
    clearTimeout(this.timeout)
    this.options.shutdown()
  }
}
