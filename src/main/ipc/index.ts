import { type BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import { z } from 'zod'

import { type Channel, type Input, inputs, type Outputs } from '../../shared/contracts'
import type { Result } from '../../shared/types'
import type { Application } from '../application'
import { AppError, errorMessage, invariant, redact } from '../utils/errors'
import { createHandlers, type Handlers } from './handlers'

type Trusted = (url: string) => boolean

const READS: ReadonlySet<Channel> = new Set<Channel>([
  'app.snapshot',
  'app.info',
  'server.getStatus',
  'installation.get',
  'installation.cancel',
  'configuration.get',
  'sandbox.get',
  'worlds.list',
  'backups.list',
  'monitoring.getMetrics',
  'players.get',
  'players.getAdmins',
  'network.get',
  'settings.get',
])

const STOPPED_OPERATIONS: ReadonlySet<Channel> = new Set<Channel>([
  'sandbox.save',
  'sandbox.import',
  'players.saveAdmins',
  'worlds.import',
  'worlds.export',
  'worlds.copy',
  'worlds.delete',
  'backups.create',
  'backups.restore',
  'installation.selectDirectory',
  'installation.detectExistingServer',
])

function assertSender(
  owner: BrowserWindow | undefined,
  event: IpcMainInvokeEvent,
  trusted: Trusted,
): void {
  invariant(
    owner &&
      event.sender === owner.webContents &&
      event.senderFrame === owner.webContents.mainFrame &&
      trusted(event.senderFrame.url),
    'IPC_FORBIDDEN',
    'Источник запроса не разрешён.',
  )
}

async function invokeChannel<K extends Channel>(
  core: Application,
  handlers: Handlers,
  channel: K,
  input: Input<K>,
): Promise<Outputs[K]> {
  const execute = async (): Promise<Outputs[K]> => {
    if (STOPPED_OPERATIONS.has(channel)) await core.server.ensureStopped()

    return await handlers[channel](input)
  }

  if (READS.has(channel)) return await execute()

  return await core.lock.run(channel, execute)
}

function describeError(error: unknown): { code: string; message: string } {
  if (error instanceof AppError) return { code: error.code, message: error.message }

  if (error instanceof z.ZodError) {
    return { code: 'VALIDATION', message: 'Проверьте введённые значения.' }
  }

  return {
    code: 'OPERATION_FAILED',
    message: 'Не удалось выполнить операцию. Проверьте права доступа, свободное место и журнал.',
  }
}

function toErrorResult(core: Application, channel: Channel, error: unknown): Result<never> {
  const { code, message } = describeError(error)
  const details = redact(errorMessage(error, String(error)), core.logs.secrets)

  core.logs.add(`${channel}: ${code}: ${details}`, 'app', 'ERROR')

  return { ok: false, error: { code, message, details } }
}

export function registerIpc(
  core: Application,
  window: () => BrowserWindow | undefined,
  trusted: Trusted,
): void {
  const handlers = createHandlers(core)

  const register = <K extends Channel>(channel: K): void => {
    ipcMain.handle(
      `gate:${channel}`,
      async (event, payload: unknown): Promise<Result<Outputs[K]>> => {
        try {
          assertSender(window(), event, trusted)
          const input = inputs[channel].parse(payload) as Input<K>
          const data = await invokeChannel(core, handlers, channel, input)

          return { ok: true, data }
        } catch (error) {
          return toErrorResult(core, channel, error)
        }
      },
    )
  }

  for (const channel of Object.keys(inputs) as Channel[]) register(channel)
}
