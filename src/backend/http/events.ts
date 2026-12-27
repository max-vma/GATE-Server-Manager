import type { ServerResponse } from 'node:http'

import { publicProgress } from '../../main/commands/web-handlers'
import { invariant } from '../../main/utils/errors'
import type { Events } from '../../shared/contracts'
import type { Operation } from './operations'

interface Frame {
  sequence: number
  text: string
}

export class EventStream {
  sequence = 0

  private frames: Frame[] = []

  private bytes = 0

  private clients = new Map<ServerResponse, { cleanup: () => void; authorized: () => boolean }>()

  emit<K extends keyof Events>(name: K, value: Events[K]): void {
    if (name !== 'navigate') {
      this.publish(name, name === 'progress' ? publicProgress(value as Events['progress']) : value)
    }
  }

  operation(operation: Operation): void {
    this.publish('operation', operation)
  }

  private publish(name: string, value: unknown): void {
    const text = `id: ${++this.sequence}\nevent: ${name}\ndata: ${JSON.stringify(value)}\n\n`

    this.frames.push({ sequence: this.sequence, text })
    this.bytes += Buffer.byteLength(text)

    while (this.frames.length > 256 || this.bytes > 1024 * 1024) {
      const removed = this.frames.shift()

      if (removed) {
        this.bytes -= Buffer.byteLength(removed.text)
      }
    }

    for (const [response, client] of this.clients) {
      if (!client.authorized() || !response.write(text)) {
        response.destroy()
      }
    }
  }

  connect(response: ServerResponse, after: number, authorized: () => boolean): void {
    invariant(this.clients.size < 16, 'RATE_LIMIT', 'Event connection limit reached.')
    response.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      'X-Accel-Buffering': 'no',
      'X-Content-Type-Options': 'nosniff',
    })
    const earliest = this.frames[0]?.sequence ?? this.sequence + 1

    if (after < earliest - 1 || after > this.sequence) {
      response.end('event: resync\ndata: {}\n\n')

      return
    }

    for (const frame of this.frames) {
      if (frame.sequence > after && !response.write(frame.text)) {
        response.destroy()

        return
      }
    }

    response.write(': connected\n\n')
    const timer = setInterval(() => {
      if (!authorized() || !response.write(': heartbeat\n\n')) {
        response.destroy()
      }
    }, 15_000)

    const cleanup = (): void => {
      clearInterval(timer)
      this.clients.delete(response)
    }

    this.clients.set(response, { cleanup, authorized })
    response.once('close', cleanup)
  }

  close(): void {
    for (const [response, client] of this.clients) {
      client.cleanup()
      response.end()
    }
  }
}
