import { type BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'

import { type Channel, inputs, type Outputs } from '../../shared/contracts'
import type { Result } from '../../shared/types'
import type { Application } from '../application'
import { invariant } from '../utils/errors'

type Trusted = (url: string) => boolean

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

export function registerIpc(
  core: Application,
  window: () => BrowserWindow | undefined,
  trusted: Trusted,
): void {
  const register = <K extends Channel>(channel: K): void => {
    ipcMain.handle(
      `gate:${channel}`,
      async (event, payload: unknown): Promise<Result<Outputs[K]>> => {
        try {
          assertSender(window(), event, trusted)

          return await core.commands.result(channel, payload)
        } catch (error) {
          return core.commands.failure(channel, error)
        }
      },
    )
  }

  for (const channel of Object.keys(inputs) as Channel[]) register(channel)
}
