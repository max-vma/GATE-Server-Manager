import { execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

import { z } from 'zod'

import type { ServerConfig } from '../../shared/schemas'
import { abiotic } from '../games/abiotic-factor/adapter'
import { rejectLinks } from './filesystem'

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
  inspect(executable: string): Promise<ProcessIdentity[]>
  launch(root: string, config: ServerConfig): Promise<number>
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

  async inspect(executable: string): Promise<ProcessIdentity[]> {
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
        executable,
      ],
      { windowsHide: true, shell: false, timeout: 15000, maxBuffer: 1024 * 1024, encoding: 'utf8' },
    )

    return z.array(identitySchema).parse(JSON.parse(stdout.trim().replace(/^\uFEFF/, '')))
  }

  async launch(root: string, config: ServerConfig): Promise<number> {
    const exe = abiotic.executable(root)

    await rejectLinks(exe)

    return new Promise((resolve, reject) => {
      const child = spawn(exe, abiotic.args(config), {
        cwd: path.dirname(exe),
        shell: false,
        detached: true,
        stdio: 'ignore',
        windowsHide: false,
      })

      child.once('error', reject)
      child.once('spawn', () => {
        child.unref()

        if (child.pid === undefined) {
          reject(new Error('Не удалось получить идентификатор процесса сервера.'))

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
