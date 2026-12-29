import { timingSafeEqual } from 'node:crypto'
import type { Readable, Writable } from 'node:stream'

import { z } from 'zod'

const secret = z.string().regex(/^[a-f0-9]{64}$/)
const messageSchema = z.object({ type: z.enum(['initialize', 'shutdown']), token: secret }).strict()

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

  async ready(details: { origin: string; instance: string; dataDirectory: string }): Promise<void> {
    if (!(await this.initialized) || !this.token || this.closed) {
      throw new Error('Launcher channel is not initialized.')
    }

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
      }
    } catch {
      // No input or secret is reflected into diagnostics.
    }

    this.close()

    return false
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
