import { randomUUID } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import { rejectLinks } from '../../main/infra/filesystem'
import { invariant } from '../../main/utils/errors'
import { cleanOwnedRun, cleanStaging, STAGE_MARKER, STAGE_MARKER_FILE } from './staging-cleanup'

interface Download {
  file: string
  owner: string
  name: string
  expires: number
  busy: boolean
}

export class Transfers {
  private directory: string

  private downloads = new Map<string, Download>()

  private pending = 0

  private timer: NodeJS.Timeout

  private streams = new Set<Readable>()

  constructor(root: string) {
    this.directory = path.join(root, 'http-staging', randomUUID())
    this.timer = setInterval(() => {
      void this.expire().catch(() => {})
    }, 30_000)
    this.timer.unref()
  }

  async initialize(): Promise<void> {
    await rejectLinks(this.directory)
    await fs.mkdir(path.dirname(this.directory), { recursive: true })
    await cleanStaging(path.dirname(this.directory))
    await fs.mkdir(this.directory, { recursive: true })
    await fs.writeFile(path.join(this.directory, STAGE_MARKER_FILE), STAGE_MARKER, {
      flag: 'wx',
      mode: 0o600,
    })
  }

  allocate(extension: string): string {
    invariant(this.pending + this.downloads.size < 8, 'RATE_LIMIT', 'Transfer limit reached.')
    this.pending++

    return path.join(this.directory, `${randomUUID()}.${extension}`)
  }

  async release(file: string): Promise<void> {
    try {
      await fs.rm(file, { force: true })
    } finally {
      this.pending--
    }
  }

  async receive(body: unknown, file: string, limit: number): Promise<void> {
    invariant(body instanceof Readable, 'VALIDATION', 'Binary body required.')
    this.track(body)
    let bytes = 0
    const check = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        bytes += chunk.length

        if (bytes > limit) {
          callback(new Error('Upload exceeds limit.'))
        } else {
          callback(null, chunk)
        }
      },
    })

    await pipeline(body, check, createWriteStream(file, { flags: 'wx' }), {
      signal: AbortSignal.timeout(120_000),
    })
    invariant(bytes > 0, 'VALIDATION', 'Empty upload.')
  }

  async discardUnpublished(file: string): Promise<void> {
    if (![...this.downloads.values()].some((download) => download.file === file)) {
      await this.release(file)
    }
  }

  async publish(file: string, owner: string, name: string): Promise<string> {
    invariant(
      (await fs.stat(file)).size <= 2 * 1024 ** 3,
      'TRANSFER_LIMIT',
      'Export exceeds limit.',
    )
    const id = randomUUID()

    this.downloads.set(id, { file, owner, name, expires: Date.now() + 5 * 60_000, busy: false })
    this.pending--

    return id
  }

  take(id: string, owner: string): Download {
    const download = this.downloads.get(id)

    invariant(
      download && download.owner === owner && download.expires > Date.now() && !download.busy,
      'NOT_FOUND',
      'Download not found.',
    )
    download.busy = true

    return download
  }

  track(stream: Readable): void {
    this.streams.add(stream)
    stream.once('close', () => this.streams.delete(stream))
  }

  async remove(id: string): Promise<void> {
    const download = this.downloads.get(id)

    if (download) {
      this.downloads.delete(id)
      await fs.rm(download.file, { force: true })
    }
  }

  private async expire(): Promise<void> {
    for (const [id, download] of this.downloads) {
      if (!download.busy && download.expires <= Date.now()) {
        await this.remove(id)
      }
    }
  }

  stop(): void {
    clearInterval(this.timer)

    for (const stream of this.streams) {
      stream.destroy()
    }
  }

  async close(): Promise<void> {
    this.stop()

    await cleanOwnedRun(this.directory)
  }
}
