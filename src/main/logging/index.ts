import type { Stats } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { StringDecoder } from 'node:string_decoder'

import type { Settings } from '../../shared/schemas'
import type { LogLine } from '../../shared/types'
import { exists, rejectLinks } from '../infra/filesystem'
import { errorMessage, redact } from '../utils/errors'
import { LogLineBuffer } from './line-buffer'
import { type LogSink, silentLogSink } from './sink'

const MAX_TAIL_FILES = 2
const TAIL_WINDOW_BYTES = 128 * 1024
const MAX_READ_BYTES = 256 * 1024
const MAX_LINE_LENGTH = 8192
const MAX_PENDING_LINES = 1000
const MAX_LINES = 5000
const FLUSH_INTERVAL_MS = 250

interface LogCursor {
  position: number
  birthtime: number
  decoder: StringDecoder
  buffer: LogLineBuffer
}

interface TailFile {
  name: string
  stat: Stats
}

function detectLogLevel(text: string): LogLine['level'] {
  if (/error|fatal|exception/i.test(text)) return 'ERROR'
  if (/warn/i.test(text)) return 'WARNING'
  if (/verbose|debug/i.test(text)) return 'DEBUG'

  return 'INFO'
}

export class LogService {
  lines: LogLine[] = []

  private pending: LogLine[] = []

  private sequence = 0

  private timer: NodeJS.Timeout

  private tailTimer?: NodeJS.Timeout

  private tailBusy = false

  private cursors = new Map<string, LogCursor>()

  secrets: string[] = []

  private disposed = false

  private tailWork = Promise.resolve()

  constructor(
    private emit: (lines: LogLine[]) => void,
    private sink: LogSink = silentLogSink,
  ) {
    this.timer = setInterval(() => {
      if (this.pending.length) {
        this.emit(this.pending.splice(0))
      }
    }, FLUSH_INTERVAL_MS)
  }

  add(text: string, source: LogLine['source'] = 'app', level?: LogLine['level']): void {
    if (this.disposed) return

    for (const raw of text.split(/\r?\n/).filter(Boolean)) {
      const safe = redact(raw, this.secrets).slice(0, MAX_LINE_LENGTH)
      const parsedLevel = level ?? detectLogLevel(safe)
      const line: LogLine = {
        id: ++this.sequence,
        time: new Date().toISOString(),
        text: safe,
        source,
        level: parsedLevel,
      }

      this.lines.push(line)
      this.pending.push(line)
      this.sink.write(line)
    }

    if (this.lines.length > MAX_LINES) this.lines.splice(0, this.lines.length - MAX_LINES)

    if (this.pending.length > MAX_PENDING_LINES) {
      this.pending.splice(0, this.pending.length - MAX_PENDING_LINES)
    }
  }

  attach(stream: NodeJS.ReadableStream | null, source: LogLine['source']): void {
    if (!stream) return
    const decoder = new StringDecoder('utf8')
    const buffer = new LogLineBuffer()

    stream.on('data', (chunk: Buffer) => {
      this.add(buffer.push(decoder.write(chunk)).join('\n'), source)
    })
    stream.on('end', () => {
      this.add(buffer.push(decoder.end()).join('\n'), source)
      this.add(buffer.finish(), source)
    })
  }

  tail(directory: string): void {
    if (this.tailTimer) clearInterval(this.tailTimer)
    this.cursors.clear()
    this.tailTimer = setInterval(() => {
      this.tailWork = this.readTail(directory)
    }, 1000)
  }

  private async readTail(directory: string): Promise<void> {
    if (this.tailBusy) return
    this.tailBusy = true

    try {
      await this.refreshTail(directory)
    } catch (error) {
      this.add(`Log read error: ${errorMessage(error, String(error))}`, 'app', 'WARNING')
    } finally {
      this.tailBusy = false
    }
  }

  private async refreshTail(directory: string): Promise<void> {
    if (!(await exists(directory))) return
    await rejectLinks(directory)
    const recent = await this.recentLogs(directory)
    const active = new Set(recent.map((item) => item.name))

    for (const name of this.cursors.keys()) {
      if (!active.has(name)) this.cursors.delete(name)
    }

    for (const item of recent) await this.readLog(directory, item)
  }

  private async recentLogs(directory: string): Promise<TailFile[]> {
    const names = (await fs.readdir(directory)).filter((name) => name.endsWith('.log')).sort()
    const recent = await Promise.all(
      names.map(async (name) => ({ name, stat: await fs.stat(path.join(directory, name)) })),
    )

    recent.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)

    return recent.slice(0, MAX_TAIL_FILES)
  }

  private async readLog(directory: string, file: TailFile): Promise<void> {
    const full = path.join(directory, file.name)

    await rejectLinks(full)
    let cursor = this.cursors.get(file.name)

    if (!cursor || cursor.position > file.stat.size || cursor.birthtime !== file.stat.birthtimeMs) {
      cursor = {
        position: Math.max(0, file.stat.size - TAIL_WINDOW_BYTES),
        birthtime: file.stat.birthtimeMs,
        decoder: new StringDecoder('utf8'),
        buffer: new LogLineBuffer(file.stat.size > TAIL_WINDOW_BYTES),
      }
    }

    if (file.stat.size > cursor.position) await this.readChunk(full, file.stat.size, cursor)
    this.cursors.set(file.name, cursor)
  }

  private async readChunk(file: string, size: number, cursor: LogCursor): Promise<void> {
    const handle = await fs.open(file, 'r')

    try {
      const buffer = Buffer.alloc(Math.min(size - cursor.position, MAX_READ_BYTES))
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, cursor.position)

      cursor.position += bytesRead
      const parts = cursor.buffer.push(cursor.decoder.write(buffer.subarray(0, bytesRead)))

      this.add(parts.join('\n'), 'server')
    } finally {
      await handle.close()
    }
  }

  dispose(): void {
    this.disposed = true
    clearInterval(this.timer)
    if (this.tailTimer) clearInterval(this.tailTimer)
  }

  setLevel(level: Settings['logLevel']): void {
    this.sink.setLevel(level)
  }

  async flush(): Promise<void> {
    await this.sink.flush()
  }

  async close(): Promise<void> {
    this.dispose()
    await this.tailWork
    await this.flush()
  }
}
