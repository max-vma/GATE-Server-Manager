import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs/promises'
import net from 'node:net'
import path from 'node:path'
import { promisify } from 'node:util'

import { build } from 'vite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { temporaryDirectory } from './fixtures/temporary-directory'

const executeFile = promisify(execFile)

describe.skipIf(process.platform !== 'win32')(
  'native Windows launcher (no tray or OS changes)',
  () => {
    let temp: string
    let root: string
    let executable: string

    beforeAll(async () => {
      temp = await temporaryDirectory('gate-launcher-')
      root = path.join(temp, 'Папка с пробелами')
      executable = path.join(root, 'GATE.exe')
      await fs.mkdir(path.join(root, 'runtime'), { recursive: true })
      await fs.copyFile(process.execPath, path.join(root, 'runtime/node.exe'))
      // Runtime dependencies are linked only in this fixture. Portable ZIP uses hoisted real files.
      await fs.symlink(path.resolve('node_modules'), path.join(root, 'node_modules'), 'junction')
      await fs.writeFile(path.join(root, 'package.json'), '{"type":"module"}')
      await build({
        configFile: path.resolve('vite.backend.config.ts'),
        logLevel: 'silent',
        build: { outDir: path.join(root, 'out/backend') },
      })
      const compiler = path.join(
        process.env.WINDIR ?? 'C:\\Windows',
        'Microsoft.NET/Framework64/v4.0.30319/csc.exe',
      )
      const sources = (await fs.readdir('windows'))
        .filter((file) => file.endsWith('.cs'))
        .map((file) => path.resolve('windows', file))
      await executeFile(compiler, [
        '/nologo',
        '/target:winexe',
        '/platform:x64',
        `/out:${executable}`,
        '/r:System.Windows.Forms.dll',
        '/r:System.Drawing.dll',
        '/r:System.Web.Extensions.dll',
        ...sources,
      ])
    }, 30_000)

    afterAll(async () => {
      await fs.rm(temp, { recursive: true, force: true })
    })

    async function config(name: string, port: number): Promise<string> {
      const file = path.join(root, `${name}.json`)
      await fs.writeFile(
        file,
        JSON.stringify({ dataDirectory: path.join(root, name), http: { port } }),
      )

      return file
    }

    async function smoke(file: string): Promise<number | null> {
      const child = spawn(executable, ['--smoke-test', file], {
        shell: false,
        windowsHide: true,
        stdio: 'ignore',
        // The bundled executable is addressed absolutely; no system Node is discoverable.
        env: { ...process.env, PATH: process.env.SystemRoot ?? 'C:\\Windows' },
      })

      return new Promise((resolve, reject) => {
        child.once('error', reject)
        child.once('exit', resolve)
      })
    }

    async function listener(): Promise<net.Server> {
      const server = net.createServer((socket) => socket.end('HTTP/1.1 200 OK\r\n\r\nforeign'))
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

      return server
    }

    function port(server: net.Server): number {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Missing fixture port')

      return address.port
    }

    it('starts bundled Node with no system Node PATH, verifies health and drains; can start again', async () => {
      const reservation = await listener()
      const freePort = port(reservation)
      await new Promise<void>((resolve) => reservation.close(() => resolve()))
      const file = await config('данные менеджера', freePort)
      expect(await smoke(file)).toBe(0)
      expect(await smoke(file)).toBe(0)
      const log = await fs.readFile(path.join(root, 'данные менеджера/logs/main.log'), 'utf8')
      expect(log).toContain('Node backend initialized')
      expect(log).not.toContain('"token"')
      expect(log).not.toContain('electron')
      const data = await fs.readdir(path.join(root, 'данные менеджера'))
      expect(data).not.toContain('process.json')
      expect(data).not.toContain('steamcmd')
      expect(data).toContain('admin.json')
      expect(data).not.toContain('admin-setup-token')
    }, 60_000)

    it('signals the existing native owner from a second process rather than creating another backend', async () => {
      await executeFile(executable, ['--test-single-instance'], { timeout: 25_000 })
    }, 30_000)

    it('does not accept a foreign listener on the requested HTTP port', async () => {
      const foreign = await listener()
      try {
        expect(await smoke(await config('busy-port', port(foreign)))).toBe(2)
      } finally {
        await new Promise<void>((resolve) => foreign.close(() => resolve()))
      }
    }, 60_000)

    it('rejects an unavailable data directory without starting a game', async () => {
      const blocked = path.join(root, 'not-a-directory')
      const file = path.join(root, 'invalid.json')
      await fs.writeFile(blocked, 'fixture')
      await fs.writeFile(file, JSON.stringify({ dataDirectory: blocked }))
      expect(await smoke(file)).toBe(2)
      expect(await fs.readFile(blocked, 'utf8')).toBe('fixture')
    }, 60_000)
  },
)
