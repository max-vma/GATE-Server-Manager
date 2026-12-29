import { spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { buildLaunchArgs, executable } from '../../main/abiotic'
import type { ProcessDriver, ProcessIdentity } from '../../main/process-driver'
import { AppError, invariant } from '../../main/utils/errors'
import type { ServerConfig } from '../../shared/server/config'

interface ProcStat {
  state: string
  userTicks: number
  systemTicks: number
  startTicks: number
  residentPages: number
}

const PROC_ROOT = '/proc'
const CLOCK_TICKS_PER_SECOND = 100
const PAGE_BYTES = 4096

function parseProcStat(text: string): ProcStat | undefined {
  const close = text.lastIndexOf(')')

  if (close < 0) return undefined

  const fields = text
    .slice(close + 1)
    .trim()
    .split(/\s+/)

  if (fields.length < 22) return undefined

  const values = [fields[11], fields[12], fields[19], fields[21]].map(Number)

  if (values.some((value) => !Number.isFinite(value))) return undefined

  return {
    state: fields[0],
    userTicks: values[0],
    systemTicks: values[1],
    startTicks: values[2],
    residentPages: values[3],
  }
}

async function processCreatedAt(procRoot: string, pid: string, stat: ProcStat): Promise<string> {
  const procStat = await fs.readFile(path.join(procRoot, 'stat'), 'utf8')
  const bootTime = procStat.match(/^btime\s+(\d+)$/m)?.[1]
  const [bootId, processDirectory] = await Promise.all([
    fs.readFile(path.join(procRoot, 'sys/kernel/random/boot_id'), 'utf8'),
    fs.stat(path.join(procRoot, pid)),
  ])

  invariant(bootTime, 'PROCESS_IDENTITY', 'Linux boot time is unavailable.')

  const date = new Date(
    (Number(bootTime) + stat.startTicks / CLOCK_TICKS_PER_SECOND) * 1000,
  ).toISOString()

  return `${date}#${bootId.trim()}:${stat.startTicks}:${processDirectory.ino}`
}

async function inspectOne(
  procRoot: string,
  pid: string,
  expectedExecutable: string,
): Promise<ProcessIdentity | undefined> {
  try {
    const directory = path.join(procRoot, pid)
    const [statText, commandLine] = await Promise.all([
      fs.readFile(path.join(directory, 'stat'), 'utf8'),
      fs.readFile(path.join(directory, 'cmdline')),
    ])
    const stat = parseProcStat(statText)
    const args = commandLine.toString('utf8').split('\0').filter(Boolean)

    if (!stat || stat.state === 'Z' || !args.includes(expectedExecutable)) return undefined

    return {
      pid: Number(pid),
      executable: expectedExecutable,
      created: await processCreatedAt(procRoot, pid, stat),
      cpuSeconds: (stat.userTicks + stat.systemTicks) / CLOCK_TICKS_PER_SECOND,
      memory: stat.residentPages * PAGE_BYTES,
    }
  } catch {
    return undefined
  }
}

export class LinuxProcessDriver implements ProcessDriver {
  constructor(
    private wine = '/usr/bin/wine',
    private procRoot = PROC_ROOT,
  ) {}

  async inspect(executablePath: string): Promise<ProcessIdentity[]> {
    const expected = path.posix.resolve(executablePath)
    const entries = await fs.readdir(this.procRoot, { withFileTypes: true })
    const pids = entries.filter((entry) => entry.isDirectory() && /^\d+$/.test(entry.name))
    const results = await Promise.all(
      pids.map((entry) => inspectOne(this.procRoot, entry.name, expected)),
    )

    return results.filter((identity): identity is ProcessIdentity => identity !== undefined)
  }

  async launch(root: string, config: ServerConfig, signal?: AbortSignal): Promise<number> {
    const exe = executable(root)

    signal?.throwIfAborted()
    const child = spawn(this.wine, [exe, ...buildLaunchArgs(config)], {
      cwd: path.posix.dirname(exe),
      shell: false,
      detached: true,
      stdio: 'ignore',
    })

    return new Promise((resolve, reject) => {
      const abort = (): void => {
        child.kill('SIGTERM')
        reject(new AppError('CANCELLED', 'Server start was cancelled.'))
      }

      signal?.addEventListener('abort', abort, { once: true })
      child.once('error', (error) => {
        signal?.removeEventListener('abort', abort)
        reject(error)
      })
      child.once('spawn', () => {
        signal?.removeEventListener('abort', abort)
        child.unref()

        if (!child.pid) {
          reject(new Error('Failed to obtain Wine process identifier.'))

          return
        }

        resolve(child.pid)
      })
    })
  }

  async terminate(identity: ProcessIdentity): Promise<void> {
    const current = (await this.inspect(identity.executable)).find(
      (candidate) => candidate.pid === identity.pid && candidate.created === identity.created,
    )

    invariant(current, 'PROCESS_IDENTITY', 'Linux process identity no longer matches.')
    process.kill(current.pid, 'SIGTERM')
  }
}
