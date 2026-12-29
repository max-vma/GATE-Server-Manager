import { type ChildProcess, spawn, type SpawnOptions } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { APP_ID, executable } from '../../main/abiotic'
import { diskFree, exists, rejectLinks, writable } from '../../main/infra/filesystem'
import type { LogService } from '../../main/logging'
import type { SteamInstallationService } from '../../main/steamcmd/service'
import { AppError, errorMessage, invariant } from '../../main/utils/errors'
import type { InstallProgress } from '../../shared/types'
import { downloadLinuxSteamCmd } from './steamcmd-archive'

const MIN_FREE_BYTES = 512 * 1024 ** 2

export interface LinuxSteamState {
  success: boolean
  failed: boolean
}

export interface LinuxSteamCmdRuntime {
  download: typeof downloadLinuxSteamCmd
  spawn: (command: string, args: string[], options: SpawnOptions) => ChildProcess
}

export function linuxInstallationConfirmed(
  exitCode: number | null,
  state: LinuxSteamState,
  executableExists: boolean,
): boolean {
  return exitCode === 0 && state.success && !state.failed && executableExists
}

function streamLines(stream: NodeJS.ReadableStream, onLine: (line: string) => void): void {
  let buffer = ''

  stream.on('data', (chunk: Buffer) => {
    buffer += chunk.toString('utf8')
    const lines = buffer.split(/[\r\n]+/)

    buffer = (lines.pop() ?? '').slice(-16_384)
    lines.forEach(onLine)
  })
  stream.on('end', () => {
    if (buffer) onLine(buffer)
  })
}

export class LinuxSteamCmdService implements SteamInstallationService {
  progress: InstallProgress = { active: false, stage: 'Waiting' }

  private controller?: AbortController

  private child?: ChildProcess

  private closed = false

  private runtime: LinuxSteamCmdRuntime

  constructor(
    readonly directory: string,
    private logs: LogService,
    private emit: (progress: InstallProgress) => void,
    runtime?: LinuxSteamCmdRuntime,
  ) {
    this.runtime = runtime ?? {
      download: downloadLinuxSteamCmd,
      spawn: (command, args, options) => spawn(command, args, options),
    }
  }

  private report(progress: InstallProgress): void {
    this.progress = progress
    this.emit(progress)
  }

  async run(target: string, validate: boolean): Promise<void> {
    invariant(!this.closed, 'BACKEND_STOPPING', 'Manager is shutting down.')
    invariant(!this.controller, 'INSTALL_BUSY', 'Installation already in progress.')
    const controller = new AbortController()

    this.controller = controller
    this.report({ active: true, stage: 'Preparing' })

    try {
      await this.prepare(target, controller.signal)
      controller.signal.throwIfAborted()
      const state: LinuxSteamState = { success: false, failed: false }
      const exitCode = await this.execute(target, validate, controller.signal, state)

      controller.signal.throwIfAborted()
      invariant(
        linuxInstallationConfirmed(exitCode, state, await exists(executable(target))),
        'INSTALL_FAILED',
        'Linux SteamCMD did not confirm the Windows server installation. Check log, network, and free space.',
      )
      this.report({ active: false, stage: 'Installation verified', percent: 100 })
    } catch (error) {
      const aborted = controller.signal.aborted
      const message = aborted
        ? 'Installation cancelled. Operation can be retried.'
        : errorMessage(error, 'Installation error')

      this.report({ active: false, stage: 'Operation finished', error: message })
      if (aborted) throw new AppError('CANCELLED', message)

      throw error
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
      'Not enough free space (less than 512 MB). Full download size determined by Steam.',
    )
    await rejectLinks(this.directory)
    await fs.mkdir(this.directory, { recursive: true })
    const steamcmd = path.join(this.directory, 'steamcmd.sh')

    await rejectLinks(steamcmd)
    if (await exists(steamcmd)) return
    invariant(
      !(await fs.readdir(this.directory)).length,
      'STEAMCMD_DIRECTORY_NOT_EMPTY',
      'Refusing to download SteamCMD over unknown files.',
    )

    await this.runtime.download(this.directory, signal, (stage) => this.report(stage))
  }

  private execute(
    target: string,
    validate: boolean,
    signal: AbortSignal,
    state: LinuxSteamState,
  ): Promise<number | null> {
    const command = path.join(this.directory, 'steamcmd.sh')
    const args = [
      '+@sSteamCmdForcePlatformType',
      'windows',
      '+force_install_dir',
      target,
      '+login',
      'anonymous',
      '+app_update',
      APP_ID,
      ...(validate ? ['validate'] : []),
      '+quit',
    ]

    return new Promise((resolve, reject) => {
      const child = this.runtime.spawn(command, args, {
        cwd: this.directory,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      })

      this.child = child
      invariant(
        child.stdout && child.stderr,
        'INSTALL_FAILED',
        'SteamCMD output streams are unavailable.',
      )

      const consume = (line: string): void => {
        state.success ||= /Success!\s+App\s+'2857200'\s+fully installed/i.test(line)
        state.failed ||= /ERROR!|Failed to install|Not enough disk space/i.test(line)
        this.logs.add(line, 'installation')
        const progress = line.match(/progress:\s*([\d.]+)/i)

        if (progress) {
          this.report({
            active: true,
            stage: /validat/i.test(line) ? 'Verifying files' : 'Downloading server',
            percent: Math.max(0, Math.min(100, Number(progress[1]))),
          })
        }
      }

      streamLines(child.stdout, consume)
      streamLines(child.stderr, consume)

      const abort = (): void => {
        child.kill('SIGTERM')
      }

      signal.addEventListener('abort', abort, { once: true })
      child.once('error', (error) => {
        signal.removeEventListener('abort', abort)
        reject(error)
      })
      child.once('close', (code) => {
        signal.removeEventListener('abort', abort)
        resolve(code)
      })
    })
  }

  cancel(): void {
    this.controller?.abort()
    this.child?.kill('SIGTERM')
  }

  close(): void {
    this.closed = true
    this.cancel()
  }
}
