import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { LinuxProcessDriver } from '../src/adapters/linux/process-driver'
import { temporaryDirectory } from './fixtures/temporary-directory'

async function writeProcess(
  root: string,
  pid: number,
  executable: string,
  overrides: { startTicks?: number; zombie?: boolean } = {},
): Promise<void> {
  const directory = path.join(root, String(pid))
  const fields = Array.from({ length: 22 }, () => '0')

  fields[0] = overrides.zombie ? 'Z' : 'S'
  fields[11] = '101'
  fields[12] = '55'
  fields[19] = String(overrides.startTicks ?? 999)
  fields[21] = '512'
  await fs.mkdir(directory)
  await fs.mkdir(path.join(root, 'sys/kernel/random'), { recursive: true })
  await fs.writeFile(path.join(root, 'sys/kernel/random/boot_id'), 'fixture-boot-id\n')
  await fs.writeFile(path.join(directory, 'stat'), `${pid} (wine-preloader) ${fields.join(' ')}\n`)
  await fs.writeFile(path.join(directory, 'cmdline'), Buffer.from(`${executable}\0-log\0`))
}

describe('Linux process driver inspection', () => {
  afterEach(() => vi.restoreAllMocks())

  it('matches only the exact executable and ignores zombies', async () => {
    const root = await temporaryDirectory('gate-proc-fixture-')
    const executable = '/opt/gate/server/AbioticFactorServer.exe'

    try {
      await fs.writeFile(path.join(root, 'stat'), 'btime 1700000000\n')
      await writeProcess(root, 321, executable)
      await writeProcess(root, 322, '/opt/other/AbioticFactorServer.exe')
      await writeProcess(root, 323, executable, { zombie: true })
      const driver = new LinuxProcessDriver('/usr/bin/wine', root)
      const identities = await driver.inspect(executable)

      expect(identities).toHaveLength(1)
      const identity = identities[0]

      expect(identity).toMatchObject({
        pid: 321,
        executable,
        cpuSeconds: 1.56,
        memory: 512 * 4096,
      })
      expect(identity.created).toMatch(
        new RegExp(
          `^${new Date((1_700_000_000 + 999 / 100) * 1000).toISOString()}#fixture-boot-id:999:`,
        ),
      )
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('does not inspect command lines that only share the executable basename', async () => {
    const root = await temporaryDirectory('gate-proc-fixture-')
    const executable = '/opt/gate/server/AbioticFactorServer.exe'

    try {
      await fs.writeFile(path.join(root, 'stat'), 'btime 1700000000\n')
      await writeProcess(root, 321, 'AbioticFactorServer.exe')

      expect(await new LinuxProcessDriver('/usr/bin/wine', root).inspect(executable)).toEqual([])
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })

  it('rejects PID reuse and terminates only an exact current identity', async () => {
    const root = await temporaryDirectory('gate-proc-fixture-')
    const executable = '/opt/gate/server/AbioticFactorServer.exe'
    const driver = new LinuxProcessDriver('/usr/bin/wine', root)

    try {
      await fs.writeFile(path.join(root, 'stat'), 'btime 1700000000\n')
      await writeProcess(root, 321, executable)
      const current = (await driver.inspect(executable))[0]

      const kill = vi.spyOn(process, 'kill').mockImplementation(() => true)

      await expect(
        driver.terminate({ ...current, created: '2026-12-28T00:00:00.000Z' }),
      ).rejects.toMatchObject({
        code: 'PROCESS_IDENTITY',
      })
      expect(kill).not.toHaveBeenCalled()

      await driver.terminate(current)
      expect(kill).toHaveBeenCalledWith(321, 'SIGTERM')
    } finally {
      await fs.rm(root, { recursive: true, force: true })
    }
  })
})
