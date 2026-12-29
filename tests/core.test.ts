import { spawn } from 'node:child_process'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { buildLaunchArgs, executable } from '../src/main/abiotic'
import { inside } from '../src/main/infra/filesystem'
import { patchIni, readSection } from '../src/main/infra/ini'
import { restartDelay, sameProcess } from '../src/main/server/policy'
import { installationSucceeded, parseSteamLine } from '../src/main/steamcmd'
import { redact } from '../src/main/utils/errors'
import { OperationLock } from '../src/main/utils/lock'
import { inputs } from '../src/shared/contracts'
import { validateSandbox } from '../src/shared/sandbox'
import {
  defaultServerConfig,
  serverConfigSchema,
  settingsSchema,
  worldId,
} from '../src/shared/schemas'
import { losslessIni } from './fixtures/storage'

describe('launch arguments and contracts', () => {
  it('uses exact documented flags and masks passwords', () => {
    const config = {
      ...defaultServerConfig,
      name: 'Лаборатория GATE & Co',
      password: 'private123',
      world: 'Мир 01',
    }
    const args = buildLaunchArgs(config)
    expect(args).toContain('-SteamServerName=Лаборатория GATE & Co')
    expect(args).toContain('-WorldSaveName=Мир 01')
    expect(args).not.toContain('-NOSTEAM')
    expect(args).not.toContain('-newconsole')
    expect(args).toContain('-log')
    expect(buildLaunchArgs(config, true).join(' ')).not.toContain('private123')
    expect(executable('D:\\Серверы\\Мой сервер')).toBe(
      path.join(
        'D:\\Серверы\\Мой сервер',
        'AbioticFactor/Binaries/Win64/AbioticFactorServer-Win64-Shipping.exe',
      ),
    )
  })
  it('delivers spaces and Cyrillic as individual spawn arguments without a shell', async () => {
    const args = buildLaunchArgs({
      ...defaultServerConfig,
      name: 'Мой сервер & echo nope',
      world: 'Новый мир',
    })
    const result = await new Promise<string>((resolve, reject) => {
      const child = spawn(
        process.execPath,
        ['-e', 'process.stdout.write(JSON.stringify(process.argv.slice(1)))', '--', ...args],
        { shell: false, windowsHide: true },
      )
      let text = ''
      child.stdout.on('data', (data: Buffer) => {
        text += data.toString()
      })
      child.once('error', reject)
      child.once('close', (code) =>
        code === 0 ? resolve(text) : reject(new Error(`exit ${code}`)),
      )
    })
    expect(JSON.parse(result)).toEqual(args)
  })
  it('rejects invalid settings, traversal and unlisted IPC fields', () => {
    expect(serverConfigSchema.safeParse({ ...defaultServerConfig, maxPlayers: 25 }).success).toBe(
      false,
    )
    expect(serverConfigSchema.safeParse({ ...defaultServerConfig, queryPort: 7777 }).success).toBe(
      false,
    )
    expect(
      serverConfigSchema.safeParse({ ...defaultServerConfig, name: 'bad\n-log' }).success,
    ).toBe(false)
    for (const value of ['../Cascade', 'CON', 'A:B', 'world.', 'world '])
      expect(worldId.safeParse(value).success).toBe(false)
    expect(settingsSchema.safeParse({ monitoringIntervalSeconds: 0 }).success).toBe(false)
    expect(inputs['server.forceStop'].safeParse(false).success).toBe(false)
    expect(inputs['server.start'].safeParse({ command: 'whoami' }).success).toBe(false)
    expect(
      inputs['configuration.save'].safeParse({ ...defaultServerConfig, shell: 'cmd' }).success,
    ).toBe(false)
    expect(
      inputs['players.saveAdmins'].safeParse({ revision: '123', moderators: ['fake-id'] }).success,
    ).toBe(false)
  })
})
describe('SteamCMD output', () => {
  it('accepts only confirmed success with zero exit and expected executable', () => {
    expect(
      parseSteamLine('Update state (0x61) downloading, progress: 42.75 (123 / 300)').percent,
    ).toBe(42.75)
    expect(parseSteamLine("Success! App '2857200' fully installed.").success).toBe(true)
    expect(parseSteamLine("Success! App '1234' fully installed.").success).toBe(false)
    expect(parseSteamLine('ERROR! Failed to install app').failed).toBe(true)
    expect(installationSucceeded(0, true, false, true)).toBe(true)
    for (const [code, success, failed, file] of [
      [1, true, false, true],
      [0, false, false, true],
      [0, true, true, true],
      [0, true, false, false],
    ] as const)
      expect(installationSucceeded(code, success, failed, file)).toBe(false)
  })
})
describe('lossless INI edits', () => {
  const source = losslessIni
  it('preserves comments, unknown parameters, other sections and repeated unrelated keys', () => {
    const changed = patchIni(source, 'SandboxSettings', {
      EnemyHealthMultiplier: 2,
      HardcoreMode: false,
    })
    expect(changed).toContain('EnemyHealthMultiplier = 2 ; preserve me')
    expect(changed).toContain('UnknownKey=hello\r\n')
    expect(changed).toContain('[Other]\r\nPair=a\r\nPair=b')
    expect(readSection(changed, 'SandboxSettings').HardcoreMode).toBe('False')
  })
  it('refuses ambiguous duplicate edited keys without changing the source', () => {
    expect(() => patchIni('[SandboxSettings]\nX=1\nX=2\n', 'SandboxSettings', { X: 3 })).toThrow(
      'duplicated',
    )
  })
  it('adds absent sections and validates official ranges only', () => {
    expect(patchIni('[Other]\nX=1', 'SandboxSettings', { HardcoreMode: true })).toContain(
      '[SandboxSettings]\nHardcoreMode=True',
    )
    expect(() => validateSandbox({ EnemyHealthMultiplier: 8 })).toThrow()
    expect(() => validateSandbox({ NonexistentOption: true })).toThrow()
    expect(validateSandbox({ BonusPerkPoints: -2 })).toEqual({ BonusPerkPoints: -2 })
  })
})
describe('operational safeguards', () => {
  it('rejects unsafe paths including Windows streams, devices, and trailing dots', () => {
    for (const name of [
      '../evil',
      '/absolute',
      'C:/evil',
      'a\\b',
      'a/../../b',
      'file:stream',
      'CON.txt',
      'world./save',
      'a//b',
      'a/./b',
    ])
      expect(() => inside('D:\\safe', name)).toThrow()
    expect(inside('D:\\safe', 'Мой мир/a.sav')).toBe(path.join('D:\\safe', 'Мой мир', 'a.sav'))
  })
  it('prevents overlapping writes and releases the lock on failure', async () => {
    const lock = new OperationLock()
    let finish: (() => void) | undefined
    const running = lock.run(
      'first',
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    await expect(lock.run('second', async () => {})).rejects.toThrow('first')
    finish!()
    await running
    await expect(
      lock.run('failure', async () => {
        throw new Error('fail')
      }),
    ).rejects.toThrow('fail')
    expect(lock.busy).toBe(false)
  })
  it('bounds crash restart delays and checks PID, executable and creation time', () => {
    expect([0, 1, 2, 3].map((a) => restartDelay(a, 3))).toEqual([5000, 10000, 20000, null])
    const a = {
      pid: 42,
      executable: 'D:\\server.exe',
      created: '2026-01-01',
      cpuSeconds: 1,
      memory: 2,
    }
    expect(sameProcess(a, { ...a, executable: 'd:\\SERVER.EXE' })).toBe(true)
    expect(sameProcess(a, { ...a, created: '2026-01-02' })).toBe(false)
    expect(sameProcess(a, { ...a, executable: 'D:\\other.exe' })).toBe(false)
    expect(
      sameProcess(
        { ...a, executable: '/opt/Game/server.exe' },
        { ...a, executable: '/opt/game/server.exe' },
        'linux',
      ),
    ).toBe(false)
  })
  it('redacts known secrets even outside launch-argument lines', () => {
    expect(redact('-ServerPassword="my secret" -AdminPassword=abc token=xyz', ['xyz'])).toBe(
      '-ServerPassword=[REDACTED] -AdminPassword=[REDACTED] token=[REDACTED]',
    )
  })
})
