import { execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

import { z } from 'zod'

import type { ServerConfig } from '../../shared/server/config'
import { buildLaunchArgs, executable } from '../abiotic'
import { rejectLinks } from '../infra/filesystem'

const exec = promisify(execFile)

export const identitySchema = z.object({
  pid: z.number().int().positive(),
  executable: z.string(),
  created: z.string(),
  cpuSeconds: z.number(),
  memory: z.number(),
})
export type ProcessIdentity = z.infer<typeof identitySchema>
export interface ProcessDriver {
  inspect(executablePath: string): Promise<ProcessIdentity[]>
  launch(root: string, config: ServerConfig, signal?: AbortSignal): Promise<number>
  terminate(identity: ProcessIdentity): Promise<void>
}
export class WindowsProcessDriver implements ProcessDriver {
  private powershell = path.join(
    process.env.SystemRoot ?? 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  )

  constructor(private script: string) {}

  async inspect(executablePath: string): Promise<ProcessIdentity[]> {
    const { stdout } = await exec(
      this.powershell,
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        this.script,
        '-Action',
        'inspect',
        '-Executable',
        executablePath,
      ],
      { windowsHide: true, shell: false, timeout: 15000, maxBuffer: 1024 * 1024, encoding: 'utf8' },
    )

    return z.array(identitySchema).parse(JSON.parse(stdout.trim().replace(/^\uFEFF/, '')))
  }

  async launch(root: string, config: ServerConfig, signal?: AbortSignal): Promise<number> {
    const exe = executable(root)

    await rejectLinks(exe)
    signal?.throwIfAborted()

    return new Promise((resolve, reject) => {
      const child = spawn(exe, buildLaunchArgs(config), {
        cwd: path.dirname(exe),
        shell: false,
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      })

      child.once('error', reject)
      child.once('spawn', () => {
        child.unref()

        if (child.pid === undefined) {
          reject(new Error('Failed to obtain server process identifier.'))

          return
        }

        resolve(child.pid)
      })
    })
  }

  async terminate(identity: ProcessIdentity): Promise<void> {
    await exec(
      this.powershell,
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        this.script,
        '-Action',
        'terminate',
        '-Executable',
        identity.executable,
        '-TargetId',
        String(identity.pid),
        '-Created',
        identity.created,
      ],
      { windowsHide: true, shell: false, timeout: 20000 },
    )
  }
}
