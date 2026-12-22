import { type ChildProcess, spawn } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { StringDecoder } from 'node:string_decoder'

import type { InstallProgress } from '../../shared/types'
import { abiotic, STEAMCMD_URL } from '../games/abiotic-factor/adapter'
import { AppError, errorMessage, invariant } from '../utils/errors'
import { extractArchive } from './archives'
import { diskFree, exists, rejectLinks, writable } from './filesystem'
import type { LogService } from './logging'

const MIN_FREE_BYTES = 512 * 1024 ** 2
const DOWNLOAD_LIMIT_BYTES = 100 * 1024 ** 2
const MAX_STEAMCMD_UNPACKED = 500 * 1024 ** 2
const DOWNLOAD_TIMEOUT_MS = 120000
const MAX_STREAM_LINE = 16384
const NETWORK_ERROR =
  'Не удалось загрузить SteamCMD с сервера Valve. Проверьте интернет и повторите.'

interface SteamRunState {
  success: boolean
  failed: boolean
}

export function parseSteamLine(line: string): {
  percent?: number
  success: boolean
  failed: boolean
} {
  const progress = line.match(/progress:\s*([\d.]+)/i)

  return {
    percent: progress ? Math.max(0, Math.min(100, Number(progress[1]))) : undefined,
    success: /Success!\s+App\s+'2857200'\s+fully installed/i.test(line),
    failed: /ERROR!|Failed to install|Not enough disk space/i.test(line),
  }
}

export function installationSucceeded(
  exitCode: number | null,
  success: boolean,
  failed: boolean,
  executableExists: boolean,
): boolean {
  return exitCode === 0 && success && !failed && executableExists
}

function consumeLines(stream: NodeJS.ReadableStream, onLine: (text: string) => void): void {
  const decoder = new StringDecoder('utf8')
  let buffer = ''

  stream.on('data', (chunk: Buffer) => {
    buffer += decoder.write(chunk)
    const lines = buffer.split(/[\r\n]+/)

    buffer = (lines.pop() ?? '').slice(-MAX_STREAM_LINE)
    lines.forEach(onLine)
  })
  stream.on('end', () => onLine(buffer + decoder.end()))
}

function responseToStream(body: ReadableStream<Uint8Array>): Readable {
  const reader = body.getReader()

  return Readable.from(
    (async function* () {
      try {
        for (;;) {
          const { done, value } = await reader.read()

          if (done) break
          yield value
        }
      } finally {
        await reader.cancel()
        reader.releaseLock()
      }
    })(),
  )
}

export class SteamCmdService {
  progress: InstallProgress = { active: false, stage: 'Ожидание' }

  private controller?: AbortController

  private child?: ChildProcess

  constructor(
    public directory: string,
    private logs: LogService,
    private emit: (progress: InstallProgress) => void,
  ) {}

  private report(progress: InstallProgress): void {
    this.progress = progress
    this.emit(progress)
  }

  async run(target: string, validate: boolean): Promise<void> {
    invariant(!this.controller, 'INSTALL_BUSY', 'Установка уже выполняется.')
    const controller = new AbortController()

    this.controller = controller
    this.report({ active: true, stage: 'Подготовка' })

    try {
      await this.prepare(target, controller.signal)
      controller.signal.throwIfAborted()
      this.report({
        active: true,
        stage: 'SteamCMD: инициализация, anonymous login и загрузка',
      })
      const state: SteamRunState = { success: false, failed: false }
      const code = await this.execute(target, validate, state)

      controller.signal.throwIfAborted()
      invariant(
        installationSucceeded(
          code,
          state.success,
          state.failed,
          await exists(abiotic.executable(target)),
        ),
        'INSTALL_FAILED',
        'SteamCMD не подтвердил успешную установку. Проверьте журнал, подключение к сети и свободное место.',
      )
      this.report({ active: false, stage: 'Установка проверена', percent: 100 })
    } catch (error) {
      this.failInstall(controller, error)
    } finally {
      this.controller = undefined
      this.child = undefined
    }
  }

  private async prepare(target: string, signal: AbortSignal): Promise<void> {
    await rejectLinks(target)
    await writable(target)
    invariant(
      (await diskFree(target)) > MIN_FREE_BYTES,
      'DISK_FULL',
      'Недостаточно свободного места (менее 512 МБ). Полный размер загрузки определяет Steam.',
    )
    await fs.mkdir(this.directory, { recursive: true })
    await rejectLinks(this.directory)
    const executable = path.join(this.directory, 'steamcmd.exe')

    if (!(await exists(executable))) await this.download(signal)
  }

  private execute(target: string, validate: boolean, state: SteamRunState): Promise<number | null> {
    const executable = path.join(this.directory, 'steamcmd.exe')
    const args = [
      '+force_install_dir',
      target,
      '+login',
      'anonymous',
      '+app_update',
      abiotic.appId,
      ...(validate ? ['validate'] : []),
      '+quit',
    ]

    return new Promise<number | null>((resolve, reject) => {
      const child = spawn(executable, args, {
        cwd: this.directory,
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })

      this.child = child
      const onLine = (text: string): void => this.consumeLine(text, state)

      consumeLines(child.stdout, onLine)
      consumeLines(child.stderr, onLine)
      child.once('error', reject)
      child.once('close', resolve)
    })
  }

  private consumeLine(text: string, state: SteamRunState): void {
    const parsed = parseSteamLine(text)

    state.success ||= parsed.success
    state.failed ||= parsed.failed
    this.logs.add(text, 'installation')
    if (parsed.percent === undefined) return
    this.report({
      active: true,
      stage: /validat/i.test(text) ? 'Проверка файлов' : 'Загрузка сервера',
      percent: parsed.percent,
    })
  }

  private failInstall(controller: AbortController, error: unknown): never {
    const aborted = controller.signal.aborted
    const message = aborted
      ? 'Установка отменена. Можно повторить операцию.'
      : errorMessage(error, 'Ошибка установки')

    this.report({ active: false, stage: 'Операция завершена', error: message })
    if (aborted) throw new AppError('CANCELLED', message)

    throw error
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
      await this.downloadArchive(archive, signal)
      this.report({ active: true, stage: 'Распаковка SteamCMD' })
      await fs.rm(staging, { recursive: true, force: true })
      await extractArchive(archive, staging, MAX_STEAMCMD_UNPACKED, signal)
      invariant(
        await exists(path.join(staging, 'steamcmd.exe')),
        'ARCHIVE_INVALID',
        'Архив Valve не содержит steamcmd.exe.',
      )
      await fs.cp(staging, this.directory, { recursive: true, force: true })
    } finally {
      await fs.rm(archive, { force: true })
      await fs.rm(staging, { recursive: true, force: true })
    }
  }

  private async downloadArchive(archive: string, signal: AbortSignal): Promise<void> {
    const response = await fetch(STEAMCMD_URL, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)]),
    })
    const body = response.body

    invariant(response.ok, 'NETWORK', NETWORK_ERROR)
    invariant(
      new URL(response.url).protocol === 'https:',
      'NETWORK',
      'Недопустимый источник SteamCMD.',
    )
    invariant(body, 'NETWORK', NETWORK_ERROR)
    const total = Number(response.headers.get('content-length') ?? 0)
    const meter = this.progressMeter(total)
    const input = responseToStream(body)

    await pipeline(input, meter, createWriteStream(archive), { signal })
  }

  private progressMeter(total: number): Transform {
    let received = 0
    const started = Date.now()

    return new Transform({
      transform: (chunk: Buffer, _encoding, callback) => {
        received += chunk.length

        if (received > DOWNLOAD_LIMIT_BYTES) {
          callback(new AppError('DOWNLOAD_LIMIT', 'Архив SteamCMD превышает допустимый размер.'))

          return
        }

        this.report({
          active: true,
          stage: 'Загрузка SteamCMD с сервера Valve',
          percent: total ? (received / total) * 100 : undefined,
          bytesPerSecond: received / Math.max(1, (Date.now() - started) / 1000),
        })
        callback(null, chunk)
      },
    })
  }
}
