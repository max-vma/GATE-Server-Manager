import { type ChildProcess, spawn } from 'node:child_process'
import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import path from 'node:path'
import { PassThrough } from 'node:stream'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { APP_ID, executable, STEAMCMD_URL } from '../src/main/abiotic'
import { atomicWrite, exists } from '../src/main/infra/filesystem'
import { LogService } from '../src/main/logging'
import { SteamCmdService } from '../src/main/steamcmd'
import { archiveFixture } from './fixtures/archive'
import { temporaryDirectory } from './fixtures/temporary-directory'

vi.mock('node:child_process', () => ({ spawn: vi.fn() }))

class SteamChild extends EventEmitter {
  stdout = new PassThrough()

  stderr = new PassThrough()

  kill = vi.fn(() => {
    this.finish(null)

    return true
  })

  finish(code: number | null, text = ''): void {
    this.stdout.end(text)
    this.stderr.end()
    setImmediate(() => this.emit('close', code))
  }
}

let temp: string
let target: string
let steam: SteamCmdService
let logger: LogService
let child: SteamChild
let fetchMock: ReturnType<typeof vi.fn<typeof fetch>>

beforeEach(async () => {
  temp = await temporaryDirectory('gate-steam-')
  target = path.join(temp, 'Сервер с пробелами')
  await fs.mkdir(target)
  logger = new LogService(() => {})
  steam = new SteamCmdService(path.join(temp, 'steamcmd'), logger, () => {})
  child = new SteamChild()
  vi.mocked(spawn).mockReturnValue(child as unknown as ChildProcess)
  fetchMock = vi.fn<typeof fetch>().mockRejectedValue(new Error('Unexpected network request'))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(async () => {
  steam.cancel()
  logger.dispose()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
  await fs.rm(temp, { recursive: true, force: true })
})

function zipResponse(name: string): Response {
  const response = new Response(
    new Uint8Array(archiveFixture(name, 'synthetic executable: never run')),
  )
  Object.defineProperty(response, 'url', { value: STEAMCMD_URL })

  return response
}

describe('SteamCMD lifecycle with mocked network and child process', () => {
  it('refuses unknown SteamCMD files before downloading or deleting staging-like names', async () => {
    const file = path.join(steam.directory, 'extract', 'valuable.txt')
    await atomicWrite(file, 'preserve')
    await expect(steam.run(target, true)).rejects.toMatchObject({
      code: 'STEAMCMD_DIRECTORY_NOT_EMPTY',
    })
    expect(await fs.readFile(file, 'utf8')).toBe('preserve')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(spawn).not.toHaveBeenCalled()
  })

  it('rejects a linked SteamCMD executable without spawning it', async () => {
    const external = path.join(temp, 'external.exe')
    await atomicWrite(external, 'preserve')
    await fs.mkdir(steam.directory)
    // A junction needs no symlink privilege on Windows and is rejected before executable use.
    await fs.symlink(temp, path.join(steam.directory, 'steamcmd.exe'), 'junction')
    await expect(steam.run(target, true)).rejects.toMatchObject({ code: 'LINK_PATH' })
    expect(await fs.readFile(external, 'utf8')).toBe('preserve')
    expect(spawn).not.toHaveBeenCalled()
  })

  it('closes by cancelling the owned child and permanently rejects subsequent runs', async () => {
    await atomicWrite(path.join(steam.directory, 'steamcmd.exe'), 'fixture')
    const cancelled = expect(steam.run(target, false)).rejects.toMatchObject({ code: 'CANCELLED' })
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledOnce())
    steam.close()
    await cancelled
    expect(child.kill).toHaveBeenCalledOnce()
    await expect(steam.run(target, false)).rejects.toMatchObject({ code: 'BACKEND_STOPPING' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('downloads to staging, verifies installation and spawns only argument arrays without a shell', async () => {
    fetchMock.mockResolvedValue(zipResponse('steamcmd.exe'))
    const running = steam.run(target, true)
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledOnce())
    expect(steam.progress.active).toBe(true)
    expect(spawn).toHaveBeenCalledWith(
      path.join(steam.directory, 'steamcmd.exe'),
      [
        '+force_install_dir',
        target,
        '+login',
        'anonymous',
        '+app_update',
        APP_ID,
        'validate',
        '+quit',
      ],
      expect.objectContaining({ shell: false, windowsHide: true }),
    )
    await atomicWrite(executable(target), 'verified fixture')
    child.finish(0, `Success! App '${APP_ID}' fully installed.\n`)
    await running
    expect(steam.progress).toMatchObject({ active: false, percent: 100 })
    expect(await exists(path.join(steam.directory, 'steamcmd-download.zip'))).toBe(false)
    expect(await exists(path.join(steam.directory, 'extract'))).toBe(false)
  })

  it.each([
    { code: 1, output: `Success! App '${APP_ID}' fully installed.`, file: true },
    { code: 0, output: 'Finished without confirmation', file: true },
    { code: 0, output: `ERROR!\nSuccess! App '${APP_ID}' fully installed.`, file: true },
    { code: 0, output: `Success! App '${APP_ID}' fully installed.`, file: false },
  ])('rejects incomplete success: %j', async ({ code, output, file }) => {
    await atomicWrite(path.join(steam.directory, 'steamcmd.exe'), 'fixture: never executed')
    if (file) await atomicWrite(executable(target), 'fixture')
    const running = expect(steam.run(target, false)).rejects.toMatchObject({
      code: 'INSTALL_FAILED',
    })
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledOnce())
    child.finish(code, `${output}\n`)
    await running
    expect(steam.progress.active).toBe(false)
    expect(typeof steam.progress.error).toBe('string')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('cancels a download, cleans temporary paths, and permits another run', async () => {
    fetchMock.mockImplementationOnce(
      async (_url, options) =>
        new Promise<Response>((_resolve, reject) => {
          const signal = options!.signal!
          signal.addEventListener('abort', () => reject(new Error('download aborted')), {
            once: true,
          })
        }),
    )
    const cancelled = expect(steam.run(target, false)).rejects.toMatchObject({ code: 'CANCELLED' })
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce())
    steam.cancel()
    await cancelled
    expect(steam.progress.active).toBe(false)
    expect(await exists(path.join(steam.directory, 'steamcmd-download.zip'))).toBe(false)
    expect(await exists(path.join(steam.directory, 'extract'))).toBe(false)
    expect(spawn).not.toHaveBeenCalled()

    fetchMock.mockResolvedValueOnce(zipResponse('steamcmd.exe'))
    child = new SteamChild()
    vi.mocked(spawn).mockReturnValue(child as unknown as ChildProcess)
    const retried = steam.run(target, false)
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledOnce())
    await atomicWrite(executable(target), 'fixture')
    child.finish(0, `Success! App '${APP_ID}' fully installed.\n`)
    await retried
    expect(steam.progress.percent).toBe(100)
  })

  it('interrupts only its owned SteamCMD child and releases state after cancellation', async () => {
    await atomicWrite(path.join(steam.directory, 'steamcmd.exe'), 'fixture')
    const cancelled = expect(steam.run(target, false)).rejects.toMatchObject({ code: 'CANCELLED' })
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledOnce())
    await expect(steam.run(target, false)).rejects.toMatchObject({ code: 'INSTALL_BUSY' })
    steam.cancel()
    await cancelled
    expect(child.kill).toHaveBeenCalledOnce()
    child = new SteamChild()
    vi.mocked(spawn).mockReturnValue(child as unknown as ChildProcess)
    const retry = steam.run(target, false)
    await vi.waitFor(() => expect(spawn).toHaveBeenCalledTimes(2))
    await atomicWrite(executable(target), 'fixture')
    child.finish(0, `Success! App '${APP_ID}' fully installed.\n`)
    await retry
  })

  it('cleans extracted staging on invalid downloads without starting a process', async () => {
    fetchMock.mockResolvedValue(zipResponse('not-steamcmd.txt'))
    await expect(steam.run(target, false)).rejects.toMatchObject({ code: 'ARCHIVE_INVALID' })
    expect(await exists(path.join(steam.directory, 'extract'))).toBe(false)
    expect(await exists(path.join(steam.directory, 'steamcmd-download.zip'))).toBe(false)
    expect(spawn).not.toHaveBeenCalled()
  })
})
