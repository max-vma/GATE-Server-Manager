import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { adminFile, sandboxFile } from '../src/main/abiotic'
import { ConfigurationService } from '../src/main/configuration'
import { atomicWrite } from '../src/main/infra/filesystem'
import { losslessIni } from './fixtures/storage'
import { temporaryDirectory } from './fixtures/temporary-directory'

let temp: string
let configuration: ConfigurationService
let stopped: boolean

beforeEach(async () => {
  temp = await temporaryDirectory('gate-configuration-')
  stopped = true
  configuration = new ConfigurationService(
    () => temp,
    () => 'Cascade',
    () => {
      if (!stopped) throw new Error('server active')
    },
  )
  await atomicWrite(sandboxFile(temp, 'Cascade'), losslessIni)
})

afterEach(async () => {
  await fs.rm(temp, { recursive: true, force: true })
})

describe('runtime configuration services', () => {
  it('imports only supported sandbox values while preserving existing unknown lines and comments', async () => {
    const changed = await configuration.importSandbox(
      '[SandboxSettings]\nEnemyHealthMultiplier=2\nHardcoreMode=true\nUnknownKey=replace\n[Other]\nPair=replace',
    )
    expect(changed.values).toMatchObject({
      EnemyHealthMultiplier: '2',
      HardcoreMode: 'True',
      UnknownKey: 'hello',
    })
    expect(changed.source).toContain('; preserve me')
    expect(changed.source).toContain('[Other]\r\nPair=a\r\nPair=b')
    expect(
      (await fs.readdir(path.dirname(sandboxFile(temp, 'Cascade')))).some((name) =>
        name.endsWith('.bak'),
      ),
    ).toBe(true)
  })

  it('rejects external sandbox edits, invalid imports and writes while active', async () => {
    const original = await configuration.getSandbox()
    await fs.appendFile(sandboxFile(temp, 'Cascade'), '; external\r\n')
    await expect(
      configuration.saveSandbox({ revision: original.revision, values: { HardcoreMode: true } }),
    ).rejects.toMatchObject({ code: 'EXTERNAL_CHANGE' })
    await expect(configuration.importSandbox('[Other]\nX=1')).rejects.toMatchObject({
      code: 'INVALID_INI',
    })
    await expect(
      configuration.importSandbox('[SandboxSettings]\nHardcoreMode=maybe'),
    ).rejects.toMatchObject({ code: 'INVALID_INI' })
    stopped = false
    await expect(
      configuration.importSandbox('[SandboxSettings]\nHardcoreMode=true'),
    ).rejects.toThrow('server active')
    expect((await configuration.getSandbox()).source).toContain('; external')
  })

  it('deduplicates moderators, preserves unrelated INI content and rejects external changes', async () => {
    const first = '76561198000000001'
    const second = '76561198000000002'
    await atomicWrite(
      adminFile(temp),
      `; admin\r\n[Moderators]\r\nModerator=${first}\r\nUnknown=keep\r\n[Other]\r\nPair=a\r\nPair=b\r\n`,
    )
    const original = await configuration.getAdmins()
    expect(original.moderators).toEqual([first])
    const changed = await configuration.saveAdmins(original.revision, [second, second])
    expect(changed.moderators).toEqual([second])
    expect(changed.source).toContain('Unknown=keep\r\n[Other]\r\nPair=a\r\nPair=b')
    expect(changed.source).toContain('; admin\r\n')
    await expect(configuration.saveAdmins(original.revision, [first])).rejects.toMatchObject({
      code: 'EXTERNAL_CHANGE',
    })
    stopped = false
    await expect(configuration.saveAdmins(changed.revision, [])).rejects.toThrow('server active')
  })
})
