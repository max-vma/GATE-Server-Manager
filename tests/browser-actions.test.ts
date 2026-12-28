// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { browserApi } from '../src/renderer/src/client/browser-api'
import { confirmAction } from '../src/renderer/src/client/dialogs'

const { command } = vi.hoisted(() => ({ command: vi.fn() }))

vi.mock('../src/renderer/src/client/dialogs', () => ({ confirmAction: vi.fn() }))
vi.mock('../src/renderer/src/client/transport', () => ({
  http: { command },
  failure: vi.fn(),
}))

beforeEach(() => vi.resetAllMocks())

describe('browser force-stop confirmation boundary', () => {
  it('warns about saving and sends no command on cancellation', async () => {
    vi.mocked(confirmAction).mockResolvedValue(false)
    expect(await browserApi.server.stop()).toEqual({ ok: true, data: undefined })
    expect(confirmAction).toHaveBeenCalledWith(expect.stringContaining('Force World Save'))
    expect(confirmAction).toHaveBeenCalledWith(expect.stringContaining('не гарантирует сохранение'))
    expect(command).not.toHaveBeenCalled()
  })

  it('waits for explicit confirmation before sending only a typed force-stop command', async () => {
    let answer: ((value: boolean) => void) | undefined
    vi.mocked(confirmAction).mockReturnValue(
      new Promise((resolve) => {
        answer = resolve
      }),
    )
    command.mockResolvedValue({ ok: true, data: undefined })
    const pending = browserApi.server.stop()
    expect(command).not.toHaveBeenCalled()
    answer!(true)
    await pending
    expect(command).toHaveBeenCalledExactlyOnceWith('web.server.forceStop', {
      confirmed: true,
    })
  })

  it('returns an identity-check failure without retrying or claiming a safe save', async () => {
    vi.mocked(confirmAction).mockResolvedValue(true)
    const result = {
      ok: false as const,
      error: { code: 'IDENTITY_LOST', message: 'Rejected', details: '' },
    }
    command.mockResolvedValue(result)
    expect(await browserApi.server.forceStop(true)).toEqual(result)
    expect(command).toHaveBeenCalledOnce()
  })
})
