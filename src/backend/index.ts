import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { AppError } from '../main/utils/errors'
import { readBackendConfiguration } from './configuration'
import { startBackend } from './start'

// No server, API or game process is started merely by initializing this entry point.
const resources = path.join(path.dirname(fileURLToPath(import.meta.url)), 'resources')
let stopping = false
const started = readBackendConfiguration(process.argv.slice(2)).then((config) =>
  startBackend(config, resources, GATE_VERSION),
)

async function shutdown(): Promise<void> {
  if (stopping) return
  stopping = true

  try {
    const runtime = await started

    if (runtime.application.server.active) {
      runtime.application.logs.add(
        'Manager exiting without stopping the game. Monitoring, autorestart and UPnP renewal are ending; no save-and-exit is performed.',
        'app',
        'WARNING',
      )
    }

    await runtime.shutdown()
    if (process.connected) process.disconnect?.()
    process.stdout.write('GATE backend stopped.\n')
  } catch {
    if (process.connected) process.disconnect?.()
    process.exitCode = 1
    process.stderr.write('GATE backend shutdown failed.\n')
  }
}

process.on('SIGINT', () => {
  void shutdown()
})
process.on('SIGTERM', () => {
  void shutdown()
})
// Windows supervisors can request a clean shutdown using Node's IPC channel.
process.on('message', (message: unknown) => {
  if (message === 'shutdown') void shutdown()
})

void started
  .then((runtime) => {
    runtime.application.logs.add(
      'Node backend initialized. Game readiness is determined separately by Query.',
      'app',
      'SYSTEM',
    )
    if (!stopping)
      process.stdout.write(
        `GATE backend initialized; process status=${runtime.application.server.state.status}; game readiness is separate.\n`,
      )
  })
  .catch((error: unknown) => {
    const code = error instanceof AppError ? error.code : 'BACKEND_START_FAILED'

    process.exitCode = 1
    process.stderr.write(`GATE backend failed: ${code}.\n`)
    if (process.connected) process.disconnect?.()
  })
