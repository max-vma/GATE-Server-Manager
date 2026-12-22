import fs from 'node:fs/promises'
import path from 'node:path'
import { StringDecoder } from 'node:string_decoder'
import log from 'electron-log/main'
import type { LogLine } from '../../shared/types'
import { redact } from '../utils/errors'
import { exists, rejectLinks } from './filesystem'

export class LogService {
  lines: LogLine[] = []
  private pending: LogLine[] = []
  private sequence = 0
  private timer: NodeJS.Timeout
  private tailTimer?: NodeJS.Timeout
  private tailBusy = false
  private cursors = new Map<string, { position: number; birthtime: number; decoder: StringDecoder; rest: string }>()
  secrets: string[] = []
  constructor(private emit: (lines: LogLine[]) => void) {
    this.timer = setInterval(() => { if (this.pending.length) { this.emit(this.pending.splice(0)); } }, 250)
  }
  add(text: string, source: LogLine['source'] = 'app', level?: LogLine['level']): void {
    for (const raw of text.split(/\r?\n/).filter(Boolean)) {
      const safe = redact(raw.slice(0, 8192), this.secrets)
      const parsedLevel = level ?? (/error|fatal|exception/i.test(safe) ? 'ERROR' : /warn/i.test(safe) ? 'WARNING' : /verbose|debug/i.test(safe) ? 'DEBUG' : 'INFO')
      const line: LogLine = { id: ++this.sequence, time: new Date().toISOString(), text: safe, source, level: parsedLevel }
      this.lines.push(line); this.pending.push(line)
      if (source === 'app') log.info(safe)
    }
    if (this.lines.length > 5000) this.lines.splice(0, this.lines.length - 5000)
    if (this.pending.length > 1000) this.pending.splice(0, this.pending.length - 1000)
  }
  attach(stream: NodeJS.ReadableStream | null, source: LogLine['source']): void {
    if (!stream) return
    const decoder = new StringDecoder('utf8'); let rest = ''
    stream.on('data', (chunk: Buffer) => {
      rest += decoder.write(chunk)
      const lines = rest.split(/[\r\n]+/); rest = (lines.pop() ?? '').slice(-8192)
      this.add(lines.join('\n'), source)
    })
    stream.on('end', () => this.add(rest + decoder.end(), source))
  }
  tail(directory: string): void {
    if (this.tailTimer) clearInterval(this.tailTimer)
    this.cursors.clear()
    this.tailTimer = setInterval(() => { void this.readTail(directory) }, 1000)
  }
  private async readTail(directory: string): Promise<void> {
    if (this.tailBusy) return
    this.tailBusy = true
    try {
      if (!await exists(directory)) return
      await rejectLinks(directory)
      const names = (await fs.readdir(directory)).filter((n) => n.endsWith('.log')).sort()
      const recent = await Promise.all(names.map(async (name) => ({ name, stat: await fs.stat(path.join(directory, name)) })))
      recent.sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)
      const active = new Set(recent.slice(0, 2).map((item) => item.name))
      for (const name of this.cursors.keys()) if (!active.has(name)) this.cursors.delete(name)
      for (const { name, stat } of recent.slice(0, 2)) {
        const file = path.join(directory, name); await rejectLinks(file)
        let cursor = this.cursors.get(name)
        if (!cursor || cursor.position > stat.size || cursor.birthtime !== stat.birthtimeMs) cursor = { position: Math.max(0, stat.size - 128 * 1024), birthtime: stat.birthtimeMs, decoder: new StringDecoder('utf8'), rest: '' }
        if (stat.size > cursor.position) {
          const handle = await fs.open(file, 'r')
          try {
            const buffer = Buffer.alloc(Math.min(stat.size - cursor.position, 256 * 1024))
            const { bytesRead } = await handle.read(buffer, 0, buffer.length, cursor.position)
            cursor.position += bytesRead
            const parts = (cursor.rest + cursor.decoder.write(buffer.subarray(0, bytesRead))).split(/\r?\n/)
            cursor.rest = (parts.pop() ?? '').slice(-8192); this.add(parts.join('\n'), 'server')
          } finally { await handle.close() }
        }
        this.cursors.set(name, cursor)
      }
    } catch (error) { this.add(`Ошибка чтения логов: ${error instanceof Error ? error.message : String(error)}`, 'app', 'WARNING') }
    finally { this.tailBusy = false }
  }
  dispose(): void { clearInterval(this.timer); if (this.tailTimer) clearInterval(this.tailTimer) }
}
