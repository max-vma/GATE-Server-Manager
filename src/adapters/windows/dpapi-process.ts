import { type ChildProcessWithoutNullStreams, spawn } from 'node:child_process'
import path from 'node:path'

import { rejectLinks } from '../../main/infra/filesystem'
import { AppError, invariant } from '../../main/utils/errors'

function exchange(
  child: ChildProcessWithoutNullStreams,
  operation: 'protect' | 'unprotect',
  value: Buffer,
): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    let output = ''
    let settled = false
    const timer = setTimeout(() => fail(), 10000)

    timer.unref()

    function fail(): void {
      if (settled) return
      settled = true
      clearTimeout(timer)
      child.kill()
      reject(
        new AppError(
          operation === 'protect' ? 'SECRET_UNAVAILABLE' : 'SECRET_DECRYPT_FAILED',
          'Windows secret storage operation failed.',
        ),
      )
    }

    child.stderr.resume()
    child.once('error', fail)
    child.stdin.once('error', fail)
    child.stdout.once('error', fail)
    child.stderr.once('error', fail)
    child.stdout.on('data', (chunk: Buffer) => {
      if (settled) return
      output += chunk.toString('utf8')
      if (output.length > 65536) fail()
    })
    child.once('close', (code) => {
      if (settled) return

      if (
        code !== 0 ||
        !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(output)
      ) {
        fail()

        return
      }

      settled = true
      clearTimeout(timer)
      resolve(Buffer.from(output, 'base64'))
    })
    child.stdin.end(JSON.stringify({ operation, value: value.toString('base64') }))
  })
}

export async function runDpapi(
  script: string,
  operation: 'protect' | 'unprotect',
  value: Buffer,
): Promise<Buffer> {
  invariant(
    process.platform === 'win32',
    'SECRET_UNAVAILABLE',
    'Windows secret storage is unavailable on this platform.',
  )
  invariant(value.length <= 16384, 'SECRET_SIZE', 'Secret storage input is too large.')
  await rejectLinks(script)
  const powershell = path.join(
    process.env.SystemRoot ?? 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  )
  const child = spawn(
    powershell,
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
    {
      shell: false,
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    },
  )

  return exchange(child, operation, value)
}
