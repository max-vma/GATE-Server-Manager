import type { BrowserWindow, IpcMainInvokeEvent } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Application } from '../src/main/application'
import { registerIpc } from '../src/main/ipc'
import { inputs } from '../src/shared/contracts'
import type { Result } from '../src/shared/types'

const { handlers } = vi.hoisted(() => ({
  handlers: new Map<
    string,
    (event: IpcMainInvokeEvent, input: unknown) => Promise<Result<unknown>>
  >(),
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: (
      channel: string,
      handler: (event: IpcMainInvokeEvent, input: unknown) => Promise<Result<unknown>>,
    ) => {
      handlers.set(channel, handler)
    },
  },
}))

describe('IPC transport security before shared command execution', () => {
  const frame = { url: 'gate://app/index.html' }
  const contents = { mainFrame: frame }
  const owner = { webContents: contents } as unknown as BrowserWindow
  const result = vi.fn(async () => ({ ok: true, data: undefined }))
  const failure = vi.fn(() => ({ ok: false, error: { code: 'IPC_FORBIDDEN' } }))
  const core = { commands: { result, failure } } as unknown as Application

  beforeEach(() => {
    handlers.clear()
    vi.clearAllMocks()
    registerIpc(
      core,
      () => owner,
      (url) => url === 'gate://app/index.html',
    )
  })

  it('registers public contracts only and forwards raw payload to the executor', async () => {
    expect(handlers.size).toBe(Object.keys(inputs).length)
    expect(handlers.has('gate:server.autorestart')).toBe(false)
    expect(handlers.has('gate:backups.scheduled')).toBe(false)
    const event = { sender: contents, senderFrame: frame } as unknown as IpcMainInvokeEvent
    const payload = { command: 'invalid payload is validated by executor, not transport' }
    await handlers.get('gate:server.start')!(event, payload)
    expect(result).toHaveBeenCalledExactlyOnceWith('server.start', payload)
  })

  it.each([
    { sender: {}, senderFrame: frame },
    { sender: contents, senderFrame: { url: frame.url } },
    { sender: contents, senderFrame: undefined },
  ])('rejects foreign contents or a non-main frame: %j', async (event) => {
    expect(
      await handlers.get('gate:server.start')!(event as unknown as IpcMainInvokeEvent, undefined),
    ).toMatchObject({
      ok: false,
      error: { code: 'IPC_FORBIDDEN' },
    })
    expect(result).not.toHaveBeenCalled()
    expect(failure).toHaveBeenCalledOnce()
  })

  it('rejects an untrusted URL even on the owned main frame', async () => {
    registerIpc(
      core,
      () => owner,
      () => false,
    )
    const event = { sender: contents, senderFrame: frame } as unknown as IpcMainInvokeEvent
    await handlers.get('gate:server.start')!(event, undefined)
    expect(result).not.toHaveBeenCalled()
  })
})
