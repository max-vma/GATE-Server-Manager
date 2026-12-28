import fs from 'node:fs/promises'
import path from 'node:path'

import type { Settings } from '../../shared/schemas'
import type { LogLine } from '../../shared/types'
import { exists, rejectLinks } from '../infra/filesystem'
import { AppError } from '../utils/errors'
import type { LogSink } from './sink'

interface FileLogOptions {
  directory: string
  maxBytes?: number
  retainedFiles?: number
}

const LEVELS = { ERROR: 0, WARNING: 1, INFO: 2, SYSTEM: 2, DEBUG: 3 } as const
const THRESHOLDS = { error: 0, warn: 1, info: 2, debug: 3 } as const
const MAX_QUEUED_LINES = 1000

export class RotatingFileSink implements LogSink {
  private queue = Promise.resolve()

  private failure?: Error

  private pending = 0

  private size?: number

  private threshold = THRESHOLDS.info as number

  private file: string

  private maxBytes: number

  private retained: number

  constructor(private options: FileLogOptions) {
    this.file = path.join(options.directory, 'main.log')
    this.maxBytes = options.maxBytes ?? 1024 ** 2
    this.retained = options.retainedFiles ?? 3
  }

  setLevel(level: Settings['logLevel']): void {
    this.threshold = THRESHOLDS[level]
  }

  write(line: LogLine): void {
    if (LEVELS[line.level] > this.threshold) return

    if (this.pending >= MAX_QUEUED_LINES) {
      this.failure ??= new AppError('LOG_OVERFLOW', 'Log write queue limit reached.')

      return
    }

    this.pending += 1
    const text = `${JSON.stringify(line)}\n`

    this.queue = this.queue
      .then(() => this.append(text))
      .catch(() => {
        // Do not put filesystem errors (potentially containing secrets) in another sink.
        this.failure ??= new AppError('LOG_WRITE_FAILED', 'Could not persist manager log.')
      })
      .finally(() => {
        this.pending -= 1
      })
  }

  private async append(text: string): Promise<void> {
    await rejectLinks(this.options.directory)
    await fs.mkdir(this.options.directory, { recursive: true, mode: 0o700 })
    await rejectLinks(this.file)
    this.size ??= (await exists(this.file)) ? (await fs.stat(this.file)).size : 0
    const bytes = Buffer.byteLength(text)

    if (this.size && this.size + bytes > this.maxBytes) await this.rotate()
    await fs.appendFile(this.file, text, { mode: 0o600 })
    this.size += bytes
  }

  private async rotate(): Promise<void> {
    for (let index = this.retained; index >= 1; index -= 1) {
      const target = `${this.file}.${index}`
      const source = index === 1 ? this.file : `${this.file}.${index - 1}`

      await rejectLinks(target)
      await rejectLinks(source)
      if (index === this.retained) await fs.rm(target, { force: true })
      if (await exists(source)) await fs.rename(source, target)
    }

    this.size = 0
  }

  async flush(): Promise<void> {
    await this.queue
    if (this.failure) throw this.failure
  }
}
