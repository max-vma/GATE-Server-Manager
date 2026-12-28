import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { AppError } from '../main/utils/errors'
import { readBackendConfiguration } from './configuration'
import { LauncherChannel } from './launcher-channel'
import { startBackend } from './start'

// HTTP is started, but no game process or Steam depot is started on entry.
const resources = path.join(path.dirname(fileURLToPath(import.meta.url)), 'resources')
let stopping = false
const args = process.argv.slice(2)
const supervised = args[0] === '--launcher'
const channel = supervised
  ? new LauncherChannel({
      input: process.stdin,
      output: process.stdout,
      shutdown: () => void shutdown(),
    })
  : undefined

if (supervised) {
  // Parent loss must not interrupt drain with an unhandled diagnostic pipe error.
  process.stderr.on('error', () => {})
}

const configuration = readBackendConfiguration(
  supervised ? args.slice(1) : args,
  path.resolve(resources, '../../..'),
)
const started = configuration.then((config) => startBackend(config, resources, GATE_VERSION))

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
    if (supervised) process.stdin.destroy()
    if (process.connected) process.disconnect?.()
    if (!supervised) process.stdout.write('GATE backend stopped.\n')
  } catch {
    if (supervised) process.stdin.destroy()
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
  .then(async (runtime) => {
    runtime.application.logs.add(
      'Node backend initialized. Game readiness is determined separately by Query.',
      'app',
      'SYSTEM',
    )

    if (!stopping && channel) {
      const config = await configuration

      await channel.ready(
        {
          origin: runtime.origin,
          instance: runtime.instance,
          dataDirectory: config.dataDirectory,
          adminConfigured: runtime.adminConfigured(),
        },
        runtime.setupAdmin,
      )
    }

    if (!stopping && !supervised)
      process.stdout.write(
        `GATE backend initialized; process status=${runtime.application.server.state.status}; game readiness is separate.\n`,
      )
  })
  .catch((error: unknown) => {
    const code = error instanceof AppError ? error.code : 'BACKEND_START_FAILED'

    process.exitCode = 1
    process.stderr.write(`GATE backend failed: ${code}.\n`)

    if (supervised) {
      process.stdin.destroy()
      void shutdown()
    }

    if (process.connected) process.disconnect?.()
  })
