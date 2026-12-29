import { type ChildProcess, spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import path from 'node:path'

import { build } from 'vite'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { executable } from '../src/main/abiotic'
import { atomicWrite } from '../src/main/infra/filesystem'
import { type ProcessIdentity, WindowsProcessDriver } from '../src/main/process-driver'
import { SettingsService } from '../src/main/settings'
import { testSecrets } from './fixtures/storage'
import { temporaryDirectory } from './fixtures/temporary-directory'

describe.skipIf(process.platform !== 'win32')(
  'built Node entry point with no Electron runtime',
  () => {
    const buildDirectory = path.resolve(`out/backend-fixture-${process.pid}`)
    let temp: string
    let dataDirectory: string
    let config: string
    const children = new Set<ChildProcess>()

    beforeAll(async () => {
      await build({
        configFile: path.resolve('vite.backend.config.ts'),
        logLevel: 'silent',
        build: { outDir: buildDirectory },
      })
      for (const name of ['process.ps1', 'secret-storage.ps1']) {
        expect(await fs.readFile(path.join(buildDirectory, 'resources', name))).toEqual(
          await fs.readFile(path.resolve('resources', name)),
        )
      }
    })

    afterAll(async () => {
      await fs.rm(buildDirectory, { recursive: true, force: true })
    })

    beforeEach(async () => {
      temp = await temporaryDirectory('gate-entry-')
      dataDirectory = path.join(temp, 'Данные с пробелами')
      config = path.join(temp, 'backend.json')
      const settings = new SettingsService(dataDirectory, testSecrets)
      const root = path.join(temp, 'fake server')
      await settings.commit({ ...settings.data, directory: root })
      await atomicWrite(executable(root), 'synthetic executable: never executed')
      await atomicWrite(config, JSON.stringify({ dataDirectory }))
    })

    afterEach(async () => {
      await Promise.all(
        [...children].map(async (child) => {
          if (child.pid === undefined || child.exitCode !== null || child.signalCode !== null)
            return
          const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()))
          child.kill()
          await exited
        }),
      )
      children.clear()
      await fs.rm(temp, { recursive: true, force: true })
    })

    function launch(args = ['--config', config]): {
      child: ChildProcess
      ready: Promise<void>
      exit: Promise<number | null>
      output: () => string
    } {
      const child = spawn(process.execPath, [path.join(buildDirectory, 'index.js'), ...args], {
        shell: false,
        windowsHide: true,
        stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
      })
      children.add(child)
      let text = ''
      let initialized: (() => void) | undefined
      const ready = new Promise<void>((resolve) => {
        initialized = resolve
      })
      const append = (data: Buffer): void => {
        text += data.toString()
        if (text.includes('GATE backend initialized;') || text.includes('"type":"ready"'))
          initialized!()
      }
      child.stdout!.on('data', append)
      child.stderr!.on('data', append)
      const exit = new Promise<number | null>((resolve, reject) => {
        child.once('error', reject)
        child.once('close', resolve)
      })

      return { child, ready, exit, output: () => text }
    }

    async function waitReady(instance: ReturnType<typeof launch>): Promise<void> {
      await Promise.race([
        instance.ready,
        instance.exit.then((code) => {
          throw new Error(`Backend exited before initialization: ${code}: ${instance.output()}`)
        }),
      ])
    }

    it('initializes through real Windows inspect, rejects a second owner and shuts down cleanly', async () => {
      const first = launch()
      await waitReady(first)
      const second = launch()
      expect(await second.exit).toBe(1)
      expect(second.output()).toContain('DATA_DIRECTORY_BUSY')
      expect(first.child.connected).toBe(true)
      first.child.send('shutdown')
      expect(await first.exit).toBe(0)
      expect(first.output()).toContain('backend stopped')
      const again = launch()
      await waitReady(again)
      again.child.send('shutdown')
      expect(await again.exit).toBe(0)
      const file = await fs.readFile(path.join(dataDirectory, 'logs', 'main.log'), 'utf8')
      expect(file).toContain('Node backend initialized')
      expect(file).not.toContain('electron')
    })

    it('authenticates the native handshake, matches HTTP health and drains when the parent channel closes', async () => {
      const first = launch(['--launcher', '--config', config])
      const token = 'c'.repeat(64)
      first.child.stdin!.write(`${JSON.stringify({ type: 'initialize', token })}\n`)
      await waitReady(first)
      const message = JSON.parse(first.output().trim()) as {
        type: string
        token: string
        instance: string
        origin: string
        dataDirectory: string
      }
      expect(message).toMatchObject({ type: 'ready', token, dataDirectory })
      expect(await fs.readdir(dataDirectory)).not.toContain('admin.json')
      const health = await fetch(`${message.origin}/health`)
      expect(await health.json()).toEqual({
        service: 'gate-backend',
        ready: true,
        instance: message.instance,
      })
      const password = 'web-entry-пароль'
      const setup = await fetch(`${message.origin}/api/auth/setup`, {
        method: 'POST',
        headers: { Origin: message.origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      expect(setup.status).toBe(200)
      expect(first.output()).not.toContain(password)
      const login = await fetch(`${message.origin}/api/auth/login`, {
        method: 'POST',
        headers: { Origin: message.origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      })
      expect(login.status).toBe(200)
      first.child.stdin!.end()
      expect(await first.exit).toBe(0)
      const log = await fs.readFile(path.join(dataDirectory, 'logs/main.log'), 'utf8')
      expect(log).not.toContain(token)
      expect(log).not.toContain('"token"')
      expect(log).not.toContain(password)
    })

    it('recovers the ownership guard after a forced manager crash without stale lock deletion', async () => {
      const first = launch()
      await waitReady(first)
      first.child.kill() // Windows terminates this fixture manager, not a game process.
      await first.exit
      const again = launch()
      await waitReady(again)
      again.child.send('shutdown')
      expect(await again.exit).toBe(0)
    })

    it('recovers the same live Node fixture through the production Windows driver after manager restart', async () => {
      const settings = new SettingsService(dataDirectory, testSecrets)
      await settings.load()
      await settings.saveConfig({
        ...settings.getConfig(),
        lanOnly: true,
        port: 60001,
        queryPort: 60000,
      })
      const exe = executable(settings.data.directory!)
      await fs.copyFile(process.execPath, exe)
      const idle = spawn(exe, ['-e', 'setInterval(() => {}, 1000)'], {
        shell: false,
        windowsHide: true,
        stdio: 'ignore',
      })
      children.add(idle)
      await new Promise<void>((resolve, reject) => {
        idle.once('spawn', resolve)
        idle.once('error', reject)
      })
      const driver = new WindowsProcessDriver(path.resolve('resources/process.ps1'))
      let identity: ProcessIdentity | undefined
      await vi.waitFor(
        async () => {
          identity = (await driver.inspect(exe)).find((candidate) => candidate.pid === idle.pid)
          expect(identity).toBeDefined()
        },
        { timeout: 5000 },
      )
      await atomicWrite(
        path.join(dataDirectory, 'process.json'),
        JSON.stringify({ ...identity, config: settings.getConfig() }),
      )
      const first = launch()
      await waitReady(first)
      expect(first.output()).toContain('process status=starting')
      first.child.send('shutdown')
      expect(await first.exit).toBe(0)
      expect(idle.exitCode).toBeNull()
      expect(idle.killed).toBe(false)
      const again = launch()
      await waitReady(again)
      expect(again.output()).toContain('process status=starting')
      again.child.send('shutdown')
      expect(await again.exit).toBe(0)
      expect((await driver.inspect(exe)).some((candidate) => candidate.pid === idle.pid)).toBe(true)
    })

    it('rejects incomplete or invalid startup configuration without echoing its values', async () => {
      const missing = launch(['--config'])
      expect(await missing.exit).toBe(1)
      expect(missing.output()).toContain('BACKEND_CONFIGURATION')
      await atomicWrite(
        config,
        JSON.stringify({ dataDirectory, password: 'never-echo-this-fixture' }),
      )
      const invalid = launch()
      expect(await invalid.exit).toBe(1)
      expect(invalid.output()).not.toContain('never-echo-this-fixture')
    })

    it('migrates and attaches through the built entry point without changing the source or game', async () => {
      const originalSettings = new SettingsService(dataDirectory, testSecrets)
      await originalSettings.load()
      const game = originalSettings.data.directory!
      const source = path.join(temp, 'Electron source')
      const backups = path.join(temp, 'Existing archives')
      await fs.mkdir(source)
      await fs.mkdir(backups)
      const original = JSON.stringify({
        schemaVersion: 1,
        directory: game,
        settings: { autoRestart: true },
        config: { name: 'Migrated fixture' },
        encryptedPassword: Buffer.from('opaque legacy fixture').toString('base64'),
      })
      await atomicWrite(path.join(source, 'settings.json'), original)
      dataDirectory = path.join(temp, 'Migrated manager data')
      await atomicWrite(
        config,
        JSON.stringify({
          dataDirectory,
          migrateFrom: source,
          serverDirectory: game,
          backupDirectory: backups,
        }),
      )
      const first = launch()
      await waitReady(first)
      expect(first.output()).toContain('process status=stopped')
      first.child.send('shutdown')
      expect(await first.exit).toBe(0)
      const settings = new SettingsService(dataDirectory, testSecrets)
      await settings.load()
      expect(settings.data.schemaVersion).toBe(2)
      expect(settings.data.config.name).toBe('Migrated fixture')
      expect(settings.data.secret).toBeNull()
      expect(settings.secretLocked).toBe(true)
      expect(settings.backupRoot).toBe(backups)
      expect(await fs.readFile(path.join(source, 'settings.json'), 'utf8')).toBe(original)
      expect(await fs.readdir(source)).toEqual(['settings.json'])
      expect(await fs.readFile(executable(game), 'utf8')).toBe(
        'synthetic executable: never executed',
      )
      const copied = await fs.readFile(path.join(dataDirectory, 'settings.json'), 'utf8')
      const again = launch()
      await waitReady(again)
      again.child.send('shutdown')
      expect(await again.exit).toBe(0)
      expect(await fs.readFile(path.join(dataDirectory, 'settings.json'), 'utf8')).toBe(copied)
    })
  },
)
