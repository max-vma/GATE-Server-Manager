import fs from 'node:fs/promises'
import path from 'node:path'
import { createWriteStream } from 'node:fs'
import { spawn, type ChildProcess } from 'node:child_process'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { StringDecoder } from 'node:string_decoder'
import type { InstallProgress } from '../../shared/types'
import { STEAMCMD_URL, abiotic } from '../games/abiotic-factor/adapter'
import { extractArchive } from './archives'
import { diskFree, exists, rejectLinks, writable } from './filesystem'
import type { LogService } from './logging'
import { AppError, invariant } from '../utils/errors'

export function parseSteamLine(line: string): { percent?: number; success: boolean; failed: boolean } {
  const progress = line.match(/progress:\s*([\d.]+)/i)
  return { percent: progress ? Math.max(0, Math.min(100, Number(progress[1]))) : undefined, success: /Success!\s+App\s+'2857200'\s+fully installed/i.test(line), failed: /ERROR!|Failed to install|Not enough disk space/i.test(line) }
}
export function installationSucceeded(exitCode: number | null, success: boolean, failed: boolean, executableExists: boolean): boolean { return exitCode === 0 && success && !failed && executableExists }
export class SteamCmdService {
  progress: InstallProgress = { active: false, stage: 'Ожидание' }
  private controller?: AbortController
  private child?: ChildProcess
  constructor(public directory: string, private logs: LogService, private emit: (progress: InstallProgress) => void) {}
  private report(progress: InstallProgress): void { this.progress = progress; this.emit(progress) }
  async run(target: string, validate: boolean): Promise<void> {
    invariant(!this.controller, 'INSTALL_BUSY', 'Установка уже выполняется.')
    const controller = new AbortController(); this.controller = controller
    this.report({ active: true, stage: 'Подготовка' })
    try {
      await rejectLinks(target); await writable(target)
      invariant(await diskFree(target) > 512 * 1024 ** 2, 'DISK_FULL', 'Недостаточно свободного места (менее 512 МБ). Полный размер загрузки определяет Steam.')
      await fs.mkdir(this.directory, { recursive: true }); await rejectLinks(this.directory)
      const exe = path.join(this.directory, 'steamcmd.exe')
      if (!await exists(exe)) await this.download(controller.signal)
      controller.signal.throwIfAborted()
      this.report({ active: true, stage: 'SteamCMD: инициализация, anonymous login и загрузка' })
      let success = false, failed = false
      const code = await new Promise<number | null>((resolve, reject) => {
        const args = ['+force_install_dir', target, '+login', 'anonymous', '+app_update', abiotic.appId, ...(validate ? ['validate'] : []), '+quit']
        const child = spawn(exe, args, { cwd: this.directory, shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
        this.child = child
        const consume = (stream: NodeJS.ReadableStream): void => {
          const decoder = new StringDecoder('utf8'); let buffer = ''
          const line = (text: string): void => {
            const parsed = parseSteamLine(text); success ||= parsed.success; failed ||= parsed.failed
            this.logs.add(text, 'installation')
            if (parsed.percent !== undefined) this.report({ active: true, stage: /validat/i.test(text) ? 'Проверка файлов' : 'Загрузка сервера', percent: parsed.percent })
          }
          stream.on('data', (chunk: Buffer) => { buffer += decoder.write(chunk); const lines = buffer.split(/[\r\n]+/); buffer = (lines.pop() ?? '').slice(-16384); lines.forEach(line) })
          stream.on('end', () => line(buffer + decoder.end()))
        }
        consume(child.stdout!); consume(child.stderr!)
        child.once('error', reject); child.once('close', resolve)
      })
      controller.signal.throwIfAborted()
      invariant(installationSucceeded(code, success, failed, await exists(abiotic.executable(target))), 'INSTALL_FAILED', 'SteamCMD не подтвердил успешную установку. Проверьте журнал, подключение к сети и свободное место.')
      this.report({ active: false, stage: 'Установка проверена', percent: 100 })
    } catch (error) {
      const message = controller.signal.aborted ? 'Установка отменена. Можно повторить операцию.' : error instanceof Error ? error.message : 'Ошибка установки'
      this.report({ active: false, stage: 'Операция завершена', error: message })
      if (controller.signal.aborted) throw new AppError('CANCELLED', message)
      throw error
    } finally { this.controller = undefined; this.child = undefined }
  }
  cancel(): void {
    this.controller?.abort()
    // Only the owned SteamCMD child is interrupted, never the game process.
    this.child?.kill()
  }
  private async download(signal: AbortSignal): Promise<void> {
    const archive = path.join(this.directory, 'steamcmd-download.zip')
    const staging = path.join(this.directory, 'extract')
    this.report({ active: true, stage: 'Загрузка SteamCMD с сервера Valve' })
    try {
      const response = await fetch(STEAMCMD_URL, { signal: AbortSignal.any([signal, AbortSignal.timeout(120000)]) })
      invariant(response.ok && response.body, 'NETWORK', 'Не удалось загрузить SteamCMD с сервера Valve. Проверьте интернет и повторите.')
      invariant(new URL(response.url).protocol === 'https:', 'NETWORK', 'Недопустимый источник SteamCMD.')
      const total = Number(response.headers.get('content-length') ?? 0)
      let received = 0; const started = Date.now()
      const meter = new Transform({ transform: (chunk: Buffer, _enc, callback) => {
        received += chunk.length
        if (received > 100 * 1024 ** 2) { callback(new AppError('DOWNLOAD_LIMIT', 'Архив SteamCMD превышает допустимый размер.')); return }
        this.report({ active: true, stage: 'Загрузка SteamCMD с сервера Valve', percent: total ? received / total * 100 : undefined, bytesPerSecond: received / Math.max(1, (Date.now() - started) / 1000) }); callback(null, chunk)
      } })
      const reader = response.body.getReader()
      const input = Readable.from((async function* () {
        try { while (true) { const { done, value } = await reader.read(); if (done) break; yield value } }
        finally { await reader.cancel(); reader.releaseLock() }
      })())
      await pipeline(input, meter, createWriteStream(archive), { signal })
      this.report({ active: true, stage: 'Распаковка SteamCMD' })
      await fs.rm(staging, { recursive: true, force: true })
      await extractArchive(archive, staging, 500 * 1024 ** 2, signal)
      invariant(await exists(path.join(staging, 'steamcmd.exe')), 'ARCHIVE_INVALID', 'Архив Valve не содержит steamcmd.exe.')
      await fs.cp(staging, this.directory, { recursive: true, force: true })
    } finally { await fs.rm(archive, { force: true }); await fs.rm(staging, { recursive: true, force: true }) }
  }
}
