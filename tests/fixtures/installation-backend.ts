import path from 'node:path'
import { setTimeout } from 'node:timers/promises'

import { headlessActions } from '../../src/backend/headless-actions'
import { EventStream } from '../../src/backend/http/events'
import { attachHttp } from '../../src/backend/http-runtime'
import { initializeBackendSettings } from '../../src/backend/initialize-settings'
import { executable } from '../../src/main/abiotic'
import { atomicWrite } from '../../src/main/infra/filesystem'
import { LogService } from '../../src/main/logging'
import { startApplication } from '../../src/main/runtime'
import { AppError } from '../../src/main/utils/errors'
import type { InstallProgress } from '../../src/shared/types'
import { testSecrets } from './storage'

// Test-only host: no Steam network, OS changes, or game process can be started.
const [base, port] = process.argv.slice(2)
const dataDirectory = path.join(base, 'data')
const events = new EventStream()
const runtime = await startApplication({
  dataDirectory,
  steamDirectory: path.join(base, 'steamcmd'),
  version: 'installation-fixture',
  protectedDirectories: [base],
  processDriver: {
    inspect: async () => [],
    launch: async () => {
      throw new Error('Game launch is forbidden in this fixture')
    },
    terminate: async () => {
      throw new Error('No fixture game exists')
    },
  },
  secrets: testSecrets,
  logger: new LogService((lines) => events.emit('logs', lines)),
  emit: (name, value) => events.emit(name, value),
  desktop: headlessActions,
  initializeSettings: (settings) =>
    initializeBackendSettings(settings, { dataDirectory }, [base], base),
})
const steam = runtime.application.steam
let attempt = 0
let controller: AbortController | undefined
const report = (progress: InstallProgress): void => {
  steam.progress = progress
  events.emit('progress', progress)
}

steam.cancel = () => controller?.abort()
steam.run = async (target) => {
  attempt++
  controller = new AbortController()
  report({ active: true, stage: 'Fixture download', percent: 25 })
  try {
    await atomicWrite(path.join(steam.directory, 'steamcmd.exe'), 'mock SteamCMD: never executed')
    await atomicWrite(path.join(target, 'partial.bin'), 'partial fixture')
    if (attempt === 1) {
      await setTimeout(60000, undefined, { signal: controller.signal })
    }
    if (attempt === 2) throw new AppError('INSTALL_FAILED', 'Fixture download failed')
    await setTimeout(100)
    await atomicWrite(executable(target), 'mock game: never executed')
    report({ active: false, stage: 'Installation verified', percent: 100 })
  } catch (error) {
    const cancelled = controller.signal.aborted
    const message = cancelled ? 'Fixture cancelled; retry is available' : 'Fixture download failed'
    report({ active: false, stage: 'Operation finished', error: message })
    if (cancelled) throw new AppError('CANCELLED', message)
    throw error
  } finally {
    controller = undefined
  }
}

const backend = await attachHttp(
  runtime,
  {
    host: '127.0.0.1',
    port: Number(port),
  },
  events,
  path.resolve('out/web'),
)
const setup = await fetch(`${backend.origin}/api/auth/setup`, {
  method: 'POST',
  headers: { Origin: backend.origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({ password: 'installation-admin-fixture' }),
})

if (!setup.ok) throw new Error('Fixture administrator setup failed.')
process.on('message', (message: unknown) => {
  if (message === 'shutdown') {
    void backend.shutdown().then(() => process.disconnect?.())
  }
})
process.stdout.write(`Fixture ready: ${backend.origin}\n`)
