import type { MessageBoxOptions, MessageBoxReturnValue } from 'electron'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { confirmServerStop } from '../src/main/ipc/server-stop'

const { showMessageBox } = vi.hoisted(() => ({
  showMessageBox: vi.fn<(options: MessageBoxOptions) => Promise<MessageBoxReturnValue>>(),
}))

vi.mock('electron', () => ({ dialog: { showMessageBox } }))

describe('confirmed server shutdown', () => {
  beforeEach(() => {
    vi.resetAllMocks()
  })

  it('leaves the process running when cancelled', async () => {
    const server = { active: true, forceStop: vi.fn() }
    showMessageBox.mockResolvedValue({ response: 0, checkboxChecked: false })
    await confirmServerStop(server)
    expect(server.forceStop).not.toHaveBeenCalled()
    const options = showMessageBox.mock.calls[0][0]
    expect(options.message).toContain('Force World Save')
    expect(options.detail).toContain('принудительно')
    expect(options.buttons).toEqual(['Отмена', 'Остановить сервер'])
    expect(options.cancelId).toBe(0)
    expect(options.defaultId).toBe(0)
  })

  it('waits for explicit confirmation before invoking identity-checked termination', async () => {
    const server = { active: true, forceStop: vi.fn().mockResolvedValue(undefined) }
    let answer: ((value: MessageBoxReturnValue) => void) | undefined
    showMessageBox.mockReturnValue(
      new Promise<MessageBoxReturnValue>((resolve) => {
        answer = resolve
      }),
    )
    const stopping = confirmServerStop(server)
    expect(server.forceStop).not.toHaveBeenCalled()
    answer!({ response: 1, checkboxChecked: false })
    await stopping
    expect(server.forceStop).toHaveBeenCalledExactlyOnceWith()
  })

  it('propagates identity-check or termination failures', async () => {
    const error = new Error('Process identity mismatch')
    const server = { active: true, forceStop: vi.fn().mockRejectedValue(error) }
    showMessageBox.mockResolvedValue({ response: 1, checkboxChecked: false })
    await expect(confirmServerStop(server)).rejects.toBe(error)
    expect(server.forceStop).toHaveBeenCalledOnce()
  })

  it('ignores a server that has already stopped', async () => {
    const server = { active: false, forceStop: vi.fn() }
    await confirmServerStop(server)
    expect(showMessageBox).not.toHaveBeenCalled()
    expect(server.forceStop).not.toHaveBeenCalled()
  })

  it('does not terminate if the server exits while the dialog is open', async () => {
    const server = { active: true, forceStop: vi.fn() }
    showMessageBox.mockImplementation(() => {
      server.active = false
      return Promise.resolve({ response: 1, checkboxChecked: false })
    })
    await confirmServerStop(server)
    expect(server.forceStop).not.toHaveBeenCalled()
  })
})
