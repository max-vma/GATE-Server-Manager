import { EventEmitter } from 'node:events'
import fs from 'node:fs/promises'
import path from 'node:path'
import { PassThrough } from 'node:stream'

import { describe, expect, it, vi } from 'vitest'

import {
  linuxInstallationConfirmed,
  type LinuxSteamCmdRuntime,
  LinuxSteamCmdService,
} from '../src/adapters/linux/steamcmd'
import { validateTarEntries } from '../src/adapters/linux/steamcmd-archive'
import { executable } from '../src/main/abiotic'
import { LogService } from '../src/main/logging'
import { parseSteamLine } from '../src/main/steamcmd'
import { temporaryDirectory } from './fixtures/temporary-directory'

class FakeChild extends EventEmitter {
  stdout = new PassThrough()

  stderr = new PassThrough()

  kill = vi.fn(() => {
    queueMicrotask(() => this.emit('close', null))

    return true
  })

  unref = vi.fn()
}

describe('Linux SteamCMD safety checks', () => {
  it('accepts a bounded regular-file and directory listing', () => {
    expect(() =>
      validateTarEntries(
        'steamcmd.sh\nlinux32\nlinux32/steamcmd\n',
        '-rwxr-xr-x root/root 5000 2026-12-29 00:00 steamcmd.sh\ndrwxr-xr-x root/root 0 2026-12-29 00:00 linux32\n-rwxr-xr-x root/root 12000 2026-12-29 00:00 linux32/steamcmd\n',
      ),
    ).not.toThrow()
  })

  it.each([
    ['path traversal', '../escape', '-rw-r--r-- root/root 12 2026-12-29 00:00 ../escape'],
    ['absolute path', '/etc/passwd', '-rw-r--r-- root/root 12 2026-12-29 00:00 /etc/passwd'],
    ['symlink', 'steamcmd.sh', 'lrwxrwxrwx root/root 0 2026-12-29 00:00 steamcmd.sh -> /tmp/x'],
  ])('rejects %s from a SteamCMD archive', (_name, entry, details) => {
    expect(() => validateTarEntries(entry, details)).toThrowError(
      expect.objectContaining({ code: 'ARCHIVE_INVALID' }),
    )
  })

  it('recognizes a successful Windows depot response', () => {
    expect(parseSteamLine("Success! App '2857200' fully installed.").success).toBe(true)
  })

  it('requires success output, a zero exit code, and the expected EXE', () => {
    expect(linuxInstallationConfirmed(0, { success: true, failed: false }, true)).toBe(true)
    expect(linuxInstallationConfirmed(1, { success: true, failed: false }, true)).toBe(false)
    expect(linuxInstallationConfirmed(0, { success: false, failed: false }, true)).toBe(false)
    expect(linuxInstallationConfirmed(0, { success: true, failed: false }, false)).toBe(false)
  })

  it('runs Linux SteamCMD with the Windows platform override and verifies the EXE', async () => {
    const root = await temporaryDirectory('gate-linux-steam-')
    const directory = path.join(root, 'steamcmd')
    const target = path.join(root, 'server')
    const child = new FakeChild()
    const logs = new LogService(() => {})
    const spawnCalls: Array<{ command: string; args: string[] }> = []
    const runtime: LinuxSteamCmdRuntime = {
      download: async (steamDirectory) => {
        await fs.mkdir(steamDirectory, { recursive: true })
        await fs.writeFile(path.join(steamDirectory, 'steamcmd.sh'), '#!/bin/sh\n')
      },
      spawn: (command, args) => {
        spawnCalls.push({ command, args })
        setImmediate(() => {
          child.stdout.end("Success! App '2857200' fully installed.\n")
          child.stderr.end()
          setImmediate(() => child.emit('close', 0))
        })

        return child as never
      },
    }

    try {
      await fs.mkdir(target)
      await fs.mkdir(path.dirname(executable(target)), { recursive: true })
      await fs.writeFile(executable(target), 'fixture executable')
      const service = new LinuxSteamCmdService(directory, logs, () => {}, runtime)

      await service.run(target, true)
      expect(spawnCalls[0].args).toEqual([
        '+@sSteamCmdForcePlatformType',
        'windows',
        '+force_install_dir',
        target,
        '+login',
        'anonymous',
        '+app_update',
        '2857200',
        'validate',
        '+quit',
      ])
      expect(service.progress).toMatchObject({ active: false, percent: 100 })
    } finally {
      logs.dispose()
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('refuses unknown SteamCMD files and supports cancelling a running child', async () => {
    const root = await temporaryDirectory('gate-linux-steam-')
    const directory = path.join(root, 'steamcmd')
    const target = path.join(root, 'server')
    const logs = new LogService(() => {})
    const first = new LinuxSteamCmdService(directory, logs, () => {}, {
      download: async () => {
        throw new Error('Download should not run over unknown files.')
      },
      spawn: () => {
        throw new Error('SteamCMD should not start over unknown files.')
      },
    })

    try {
      await fs.mkdir(directory, { recursive: true })
      await fs.mkdir(target)
      await fs.writeFile(path.join(directory, 'unknown.bin'), 'preserve me')
      await expect(first.run(target, false)).rejects.toMatchObject({
        code: 'STEAMCMD_DIRECTORY_NOT_EMPTY',
      })

      await fs.rm(directory, { recursive: true })
      const child = new FakeChild()
      let announceSpawn!: () => void
      const spawned = new Promise<void>((resolve) => {
        announceSpawn = resolve
      })
      const running = new LinuxSteamCmdService(directory, logs, () => {}, {
        download: async (steamDirectory) => {
          await fs.mkdir(steamDirectory, { recursive: true })
          await fs.writeFile(path.join(steamDirectory, 'steamcmd.sh'), '#!/bin/sh\n')
        },
        spawn: () => {
          announceSpawn()

          return child as never
        },
      })
      const promise = running.run(target, false)

      await spawned
      running.cancel()

      await expect(promise).rejects.toMatchObject({ code: 'CANCELLED' })
      expect(child.kill).toHaveBeenCalledWith('SIGTERM')
    } finally {
      logs.dispose()
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})
