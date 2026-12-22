import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import CRC32 from 'crc-32'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { abiotic } from '../src/main/games/abiotic-factor/adapter'
import { extractArchive } from '../src/main/services/archives'
import { BackupService } from '../src/main/services/backups'
import { atomicWrite, exists } from '../src/main/services/filesystem'
import { readIni, saveIni } from '../src/main/services/ini'
import { migrateSettings, type SecretStorage, SettingsService } from '../src/main/services/settings'
import { WorldsService } from '../src/main/services/worlds'
import { defaultServerConfig } from '../src/shared/schemas'

let temp: string
const secrets: SecretStorage = {
  isAvailable: async () => true,
  encrypt: async (s) => Buffer.from(`test-only:${s}`),
  decrypt: async (b) => b.toString().slice(10),
}
beforeEach(async () => {
  temp = await fs.mkdtemp(path.join(os.tmpdir(), 'gate-tests-'))
})
afterEach(async () => {
  await fs.rm(temp, { recursive: true, force: true })
})
function archiveFixture(name: string, content: string, mode = 0x8000, wrongCrc = false): Buffer {
  const filename = Buffer.from(name)
  const data = Buffer.from(content)
  const crc = (CRC32.buf(data) >>> 0) + (wrongCrc ? 1 : 0)
  const header = Buffer.alloc(30)
  header.writeUInt32LE(0x04034b50)
  header.writeUInt16LE(20, 4)
  header.writeUInt32LE(crc >>> 0, 14)
  header.writeUInt32LE(data.length, 18)
  header.writeUInt32LE(data.length, 22)
  header.writeUInt16LE(filename.length, 26)
  const central = Buffer.alloc(46)
  central.writeUInt32LE(0x02014b50)
  central.writeUInt16LE(0x0314, 4)
  central.writeUInt16LE(20, 6)
  central.writeUInt32LE(crc >>> 0, 16)
  central.writeUInt32LE(data.length, 20)
  central.writeUInt32LE(data.length, 24)
  central.writeUInt16LE(filename.length, 28)
  central.writeUInt32LE((mode << 16) >>> 0, 38)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(1, 8)
  end.writeUInt16LE(1, 10)
  end.writeUInt32LE(46 + filename.length, 12)
  end.writeUInt32LE(30 + filename.length + data.length, 16)
  return Buffer.concat([header, filename, data, central, filename, end])
}
describe('persistent configuration', () => {
  it('migrates old schema, rejects future schema, never writes plaintext passwords', async () => {
    expect(migrateSettings({ schemaVersion: 0, settings: {}, config: {} }).schemaVersion).toBe(1)
    expect(() => migrateSettings({ schemaVersion: 100, settings: {}, config: {} })).toThrow()
    const settings = new SettingsService(temp, secrets)
    await settings.saveConfig({ ...defaultServerConfig, password: 'my-local-secret' })
    const text = await fs.readFile(path.join(temp, 'settings.json'), 'utf8')
    expect(text).not.toContain('my-local-secret')
    const again = new SettingsService(temp, secrets)
    await again.load()
    expect(again.getConfig().password).toBe('my-local-secret')
    const unavailable = new SettingsService(temp, { ...secrets, isAvailable: async () => false })
    await expect(
      unavailable.saveConfig({ ...defaultServerConfig, password: 'secret' }),
    ).rejects.toThrow('safeStorage')
  })
  it('preserves corrupt settings and recovers last valid backup', async () => {
    const settings = new SettingsService(temp, secrets)
    await settings.saveConfig({ ...defaultServerConfig, name: 'first' })
    await settings.saveConfig({ ...defaultServerConfig, name: 'second' })
    await fs.writeFile(path.join(temp, 'settings.json'), '{bad')
    const next = new SettingsService(temp, secrets)
    await next.load()
    expect(next.recovered).toBe(true)
    expect(next.data.config.name).toBe('first')
    expect((await fs.readdir(temp)).some((name) => name.includes('.corrupt-'))).toBe(true)
  })
  it('rejects external INI changes and backs up accepted changes', async () => {
    const file = path.join(temp, 'мир с пробелами', 'SandboxSettings.ini')
    await atomicWrite(file, '[SandboxSettings]\nX=1')
    const original = await readIni(file)
    await fs.writeFile(file, '[SandboxSettings]\nX=2')
    await expect(saveIni(file, original.revision, 'changed')).rejects.toThrow('изменён')
    const changed = await readIni(file)
    await saveIni(file, changed.revision, '[SandboxSettings]\nX=3')
    const backup = (await fs.readdir(path.dirname(file))).find((name) => name.endsWith('.bak'))!
    expect(await fs.readFile(path.join(path.dirname(file), backup), 'utf8')).toContain('X=2')
  })
})
describe('streaming ZIP validation', () => {
  it.each(['../escape.sav', 'C:/escape.sav', 'file:stream', 'CON.sav', 'folder./file.sav'])(
    'rejects path %s',
    async (name) => {
      const file = path.join(temp, 'bad.zip')
      await fs.writeFile(file, archiveFixture(name, 'save'))
      await expect(extractArchive(file, path.join(temp, 'output'))).rejects.toThrow()
      expect(await exists(path.join(temp, 'escape.sav'))).toBe(false)
    },
  )
  it('rejects symbolic links, excessive size and CRC corruption', async () => {
    const file = path.join(temp, 'bad.zip')
    await fs.writeFile(file, archiveFixture('link.sav', 'outside', 0xa000))
    await expect(extractArchive(file, path.join(temp, 'link'))).rejects.toThrow()
    await fs.writeFile(file, archiveFixture('good.sav', 'save-data'))
    await expect(extractArchive(file, path.join(temp, 'size'), 2)).rejects.toThrow('превышает')
    await fs.writeFile(file, archiveFixture('good.sav', 'save-data', 0x8000, true))
    await expect(extractArchive(file, path.join(temp, 'crc'))).rejects.toThrow('CRC')
  })
  it('rejects a junction destination', async () => {
    const external = path.join(temp, 'external')
    await fs.mkdir(external)
    const link = path.join(temp, 'link')
    await fs.symlink(external, link, 'junction')
    const file = path.join(temp, 'a.zip')
    await fs.writeFile(file, archiveFixture('test.sav', 'save'))
    await expect(extractArchive(file, link)).rejects.toThrow('junction')
    expect(await fs.readdir(external)).toEqual([])
  })
})
describe('backup and worlds transactions', () => {
  it('creates verified manifests and restores through staging with a pre-restore backup', async () => {
    const root = path.join(temp, 'Сервер с пробелами')
    const settings = new SettingsService(path.join(temp, 'prefs'), secrets)
    await settings.commit({ ...settings.data, directory: root })
    const save = path.join(abiotic.worlds(root), 'Cascade', 'World.sav')
    await atomicWrite(save, 'original-world-data')
    await atomicWrite(path.join(abiotic.saved(root), 'Config', 'Unknown.ini'), '; preserve')
    const backups = new BackupService(settings, '0.1.0', () => {})
    const backup = await backups.create('manual')
    expect(backup.size).toBe(Buffer.byteLength('original-world-data; preserve'))
    expect((await backups.list())[0].id).toBe(backup.id)
    await fs.writeFile(save, 'modified-world')
    await backups.restore(backup.id)
    expect(await fs.readFile(save, 'utf8')).toBe('original-world-data')
    expect((await backups.list()).some((b) => b.reason === 'restore')).toBe(true)
    const busy = new BackupService(settings, '0.1.0', () => {
      throw new Error('server active')
    })
    await expect(busy.create('manual')).rejects.toThrow('server active')
    await expect(busy.restore(backup.id)).rejects.toThrow('server active')
  })
  it('keeps current saves intact when restore archive is invalid', async () => {
    const root = path.join(temp, 'server')
    const settings = new SettingsService(path.join(temp, 'prefs'), secrets)
    await settings.commit({ ...settings.data, directory: root })
    const save = path.join(abiotic.worlds(root), 'Cascade', 'World.sav')
    await atomicWrite(save, 'valuable')
    const backups = new BackupService(settings, '0.1.0', () => {})
    const id = randomUUID()
    await fs.mkdir(settings.backupRoot, { recursive: true })
    await fs.writeFile(backups.archive(id), 'not zip')
    await expect(backups.restore(id)).rejects.toThrow()
    expect(await fs.readFile(save, 'utf8')).toBe('valuable')
  })
  it('exports, imports and copies a world; prevents active deletion and traversal', async () => {
    const root = path.join(temp, 'server')
    await atomicWrite(path.join(abiotic.worlds(root), 'Cascade', 'World.sav'), 'saved-world')
    const worlds = new WorldsService(
      () => root,
      () => 'Cascade',
      () => {},
      async () => {},
    )
    expect((await worlds.list())[0].active).toBe(true)
    const archive = path.join(temp, 'Мой мир.zip')
    await worlds.export('Cascade', archive)
    await worlds.import(archive)
    await worlds.copy('Cascade')
    expect((await worlds.list()).length).toBe(3)
    await expect(worlds.delete('Cascade')).rejects.toThrow('другой активный мир')
    expect(() => worlds.resolve('../server')).toThrow()
  })
})
