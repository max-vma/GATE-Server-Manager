import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { EventStream } from '../src/backend/http/events'
import { createHttpServer } from '../src/backend/http/server'
import { executable, sandboxFile } from '../src/main/abiotic'
import { Application } from '../src/main/application'
import { atomicWrite } from '../src/main/infra/filesystem'
import { LogService } from '../src/main/logging'
import type { Result } from '../src/shared/types'
import { silentDesktop } from './fixtures/application'
import { archiveFixture } from './fixtures/archive'
import { ControlledDriver } from './fixtures/controlled-driver'
import { testSecrets } from './fixtures/storage'
import { temporaryDirectory } from './fixtures/temporary-directory'

let root: string
let core: Application
let http: Awaited<ReturnType<typeof createHttpServer>>
let headers: Record<string, string>
const origin = 'http://127.0.0.1:3210'

beforeEach(async () => {
  root = await temporaryDirectory('gate-transfers-')
  core = new Application({
    dataDirectory: path.join(root, 'data'),
    steamDirectory: path.join(root, 'steam'),
    version: 'fixture',
    protectedDirectories: [],
    processDriver: new ControlledDriver(),
    secrets: testSecrets,
    logger: new LogService(() => {}),
    emit: () => {},
    desktop: silentDesktop,
  })
  await core.settings.load()
  await core.settings.commit({ ...core.settings.data, directory: path.join(root, 'game') })
  await atomicWrite(executable(core.root), 'synthetic executable: never executed')
  await atomicWrite(
    sandboxFile(core.root, 'Cascade'),
    '[SandboxSettings]\nEnemyHealthMultiplier=1\nUnknown=keep\n',
  )
  await core.server.initialize()
  const web = path.join(root, 'web')
  await atomicWrite(path.join(web, 'index.html'), '<!doctype html><title>fixture web</title>')
  http = await createHttpServer(
    core,
    { host: '127.0.0.1', port: 3210, allowRemote: false },
    new EventStream(),
    web,
  )
  const token = await fs.readFile(path.join(core.settings.root, 'admin-setup-token'), 'utf8')
  const setup = await http.server.inject({
    method: 'POST',
    url: '/api/auth/setup',
    headers: { host: '127.0.0.1:3210', origin },
    payload: { token, password: 'transfer-admin-fixture' },
  })
  const session = setup.json<{ csrf: string }>()
  headers = {
    host: '127.0.0.1:3210',
    origin,
    cookie: String(setup.headers['set-cookie']).split(';')[0],
    'x-csrf-token': session.csrf,
    'x-gate-instance': http.instance,
  }
})

afterEach(async () => {
  await http.close()
  await core.shutdown()
  vi.restoreAllMocks()
  await fs.rm(root, { recursive: true, force: true })
})

async function complete(
  response: Awaited<ReturnType<typeof http.server.inject>>,
): Promise<Result<unknown>> {
  expect(response.statusCode).toBe(202)
  const { operation } = response.json<{ operation: { id: string } }>()
  let result: Result<unknown> | undefined
  await vi.waitFor(async () => {
    const current = await http.server.inject({ url: `/api/operations/${operation.id}`, headers })
    const data = current.json<{ operation: { result?: Result<unknown> } }>()
    result = data.operation.result
    expect(result).toBeDefined()
  })

  return result!
}

async function stagedFiles(): Promise<string[]> {
  const stage = path.join(core.settings.root, 'http-staging')
  const runs = await fs.readdir(stage)
  const files = await Promise.all(runs.map((run) => fs.readdir(path.join(stage, run))))

  return files.flat().filter((file) => file !== '.gate-stage')
}

describe('browser static host and restricted staged file transfer', () => {
  it('serves only built web assets with a usable CSP and never falls back for API or traversal', async () => {
    const page = await http.server.inject({ url: '/', headers: { host: headers.host } })
    expect(page.statusCode).toBe(200)
    expect(page.body).toContain('fixture web')
    expect(page.headers['content-security-policy']).toContain("script-src 'self'")
    expect(
      (
        await http.server.inject({
          url: '/configuration',
          headers: { host: headers.host, accept: 'text/html' },
        })
      ).statusCode,
    ).toBe(200)
    expect(
      (
        await http.server.inject({
          url: '/api/unknown',
          headers: { host: headers.host, accept: 'text/html' },
        })
      ).statusCode,
    ).toBe(404)
    const traversal = await http.server.inject({ url: '/%2e%2e/data/settings.json', headers })
    expect(traversal.body).not.toContain('schemaVersion')
  })

  it('requires auth/CSRF/instance before accepting a binary upload or creating a staged file', async () => {
    for (const authHeaders of [
      { host: headers.host, origin },
      { ...headers, 'x-csrf-token': 'wrong' },
      { ...headers, 'x-gate-instance': randomUUID() },
    ]) {
      const response = await http.server.inject({
        method: 'POST',
        url: '/api/files/sandbox/import',
        headers: {
          ...authHeaders,
          'content-type': 'application/octet-stream',
          'x-request-id': randomUUID(),
        },
        payload: Buffer.from('[SandboxSettings]\n'),
      })
      expect([401, 403, 409]).toContain(response.statusCode)
    }
    expect(await stagedFiles()).toEqual([])
  })

  it('imports bounded INI under the common lock, preserves unknown destination lines and removes staging', async () => {
    const response = await http.server.inject({
      method: 'POST',
      url: '/api/files/sandbox/import',
      headers: {
        ...headers,
        'content-type': 'application/octet-stream',
        'x-request-id': randomUUID(),
      },
      payload: Buffer.from('[SandboxSettings]\nEnemyHealthMultiplier=2\n'),
    })
    expect(await complete(response)).toMatchObject({ ok: true })
    const source = await fs.readFile(sandboxFile(core.root, 'Cascade'), 'utf8')
    expect(source).toContain('EnemyHealthMultiplier=2')
    expect(source).toContain('Unknown=keep')
    expect(await stagedFiles()).toEqual([])
  })

  it('streams a session-bound single-use download, then removes its temporary file', async () => {
    const response = await http.server.inject({
      method: 'POST',
      url: '/api/files/sandbox/export',
      headers,
      payload: { requestId: randomUUID() },
    })
    const result = (await complete(response)) as Result<{ downloadId: string }>
    expect(result.ok).toBe(true)
    if (!result.ok) {
      throw new Error('Missing download')
    }
    const url = `/api/downloads/${result.data.downloadId}`
    expect((await http.server.inject({ url, headers: { host: headers.host } })).statusCode).toBe(
      401,
    )
    const secondLogin = await http.server.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers,
      payload: { password: 'transfer-admin-fixture' },
    })
    const otherCookie = String(secondLogin.headers['set-cookie']).split(';')[0]
    expect(
      (await http.server.inject({ url, headers: { ...headers, cookie: otherCookie } })).statusCode,
    ).toBe(404)
    const file = await http.server.inject({ url, headers })
    expect(file.statusCode).toBe(200)
    expect(file.body).toContain('Unknown=keep')
    expect(file.headers['content-disposition']).toContain('GATE-sandbox.ini')
    await vi.waitFor(async () => expect(await stagedFiles()).toEqual([]))
    expect((await http.server.inject({ url, headers })).statusCode).toBe(404)
  })

  it('rejects invalid or oversized files and cleans up after a failed import', async () => {
    for (const payload of [Buffer.from('not a ZIP'), Buffer.alloc(2 * 1024 ** 2 + 1)]) {
      const kind = payload.length > 100 ? 'sandbox' : 'worlds'
      const response = await http.server.inject({
        method: 'POST',
        url: `/api/files/${kind}/import`,
        headers: {
          ...headers,
          'content-type': 'application/octet-stream',
          'x-request-id': randomUUID(),
        },
        payload,
      })
      if (response.statusCode === 202) {
        expect(await complete(response)).toMatchObject({ ok: false })
      } else {
        expect(response.statusCode).toBeGreaterThanOrEqual(400)
      }
      expect(await stagedFiles()).toEqual([])
    }
  })

  it('rejects old configuration revisions without changing any stored fields or secret', async () => {
    const first = await core.commands.execute('web.snapshot', undefined)
    await core.commands.execute('web.password.change', {
      action: 'replace',
      value: 'concurrent-fixture',
    })
    const { password: ignored, ...config } = core.settings.data.config
    expect(ignored).toBe('')
    expect(
      await core.commands.result('web.configuration.apply', {
        revision: first.app.configurationRevision,
        config: { ...config, name: 'stale' },
        password: { action: 'keep' },
      }),
    ).toMatchObject({ ok: false, error: { code: 'EXTERNAL_CHANGE' } })
    expect(core.settings.data.config.name).not.toBe('stale')
    await core.commands.execute('settings.save', {
      ...core.settings.preferences,
      logLevel: 'debug',
    })
    expect(
      await core.commands.result('web.settings.save', {
        revision: first.app.settingsRevision,
        settings: { ...core.settings.preferences, logLevel: 'info' },
      }),
    ).toMatchObject({ ok: false, error: { code: 'EXTERNAL_CHANGE' } })
    expect(core.settings.preferences.logLevel).toBe('debug')
  })

  it('does not apply an old sandbox draft to a newly selected world', async () => {
    const document = await core.commands.execute('sandbox.get', undefined)
    await core.settings.commit({
      ...core.settings.data,
      config: { ...core.settings.data.config, world: 'OtherFixture' },
    })
    expect(
      await core.commands.result('sandbox.save', {
        revision: document.revision,
        world: document.world,
        values: { EnemyHealthMultiplier: 2 },
      }),
    ).toMatchObject({ ok: false, error: { code: 'EXTERNAL_CHANGE' } })
  })

  it('imports and exports a synthetic world ZIP through the existing archive safeguards', async () => {
    const response = await http.server.inject({
      method: 'POST',
      url: '/api/files/worlds/import',
      headers: {
        ...headers,
        'content-type': 'application/octet-stream',
        'x-request-id': randomUUID(),
      },
      payload: archiveFixture('fixture.sav', 'synthetic save'),
    })
    expect(await complete(response)).toMatchObject({ ok: true })
    const world = (await core.worlds.list()).find((item) => item.id !== 'Cascade')
    expect(world).toBeDefined()
    const prepared = await http.server.inject({
      method: 'POST',
      url: '/api/files/worlds/export',
      headers,
      payload: { requestId: randomUUID(), id: world!.id },
    })
    const result = (await complete(prepared)) as Result<{ downloadId: string }>
    if (!result.ok) {
      throw new Error('Missing world download')
    }
    const zip = await http.server.inject({
      url: `/api/downloads/${result.data.downloadId}`,
      headers,
    })
    expect(zip.statusCode).toBe(200)
    expect(zip.rawPayload.readUInt32LE(0)).toBe(0x04034b50)
    await vi.waitFor(async () => expect(await stagedFiles()).toEqual([]))
  })

  it.each([
    archiveFixture('../../escape.sav', 'invalid'),
    archiveFixture('link.sav', 'invalid', 0xa000),
    archiveFixture('bad-crc.sav', 'invalid', 0x8000, true),
  ])('rejects unsafe world ZIPs through HTTP without leaving staged files', async (payload) => {
    const response = await http.server.inject({
      method: 'POST',
      url: '/api/files/worlds/import',
      headers: {
        ...headers,
        'content-type': 'application/octet-stream',
        'x-request-id': randomUUID(),
      },
      payload,
    })
    expect(await complete(response)).toMatchObject({ ok: false })
    expect(await stagedFiles()).toEqual([])
    expect((await core.worlds.list()).every((world) => world.id === 'Cascade')).toBe(true)
  })
})
