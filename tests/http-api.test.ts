import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import { type IncomingMessage, request as httpRequest } from 'node:http'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { backendConfigurationSchema } from '../src/backend/configuration'
import { EventStream } from '../src/backend/http/events'
import { createHttpServer } from '../src/backend/http/server'
import { Application } from '../src/main/application'
import { LogService } from '../src/main/logging'
import { defaultServerConfig } from '../src/shared/schemas'
import type { PublicConfig } from '../src/shared/web-contracts'
import { silentDesktop } from './fixtures/application'
import { ControlledDriver } from './fixtures/controlled-driver'
import { testSecrets } from './fixtures/storage'
import { temporaryDirectory } from './fixtures/temporary-directory'

let temp: string
let core: Application
let http: Awaited<ReturnType<typeof createHttpServer>>
let events: EventStream
let cookie: string
let csrf: string
const origin = 'http://127.0.0.1:3210'
const password = 'fixture-admin-password'

beforeEach(async () => {
  temp = await temporaryDirectory('gate-http-')
  events = new EventStream()
  core = new Application({
    dataDirectory: temp,
    steamDirectory: path.join(temp, 'steam'),
    version: 'test',
    protectedDirectories: [],
    processDriver: new ControlledDriver(),
    secrets: testSecrets,
    logger: new LogService((lines) => events.emit('logs', lines)),
    emit: (name, value) => events.emit(name, value),
    desktop: silentDesktop,
  })
  await core.settings.load()
  http = await createHttpServer(core, { host: '127.0.0.1', port: 3210, allowRemote: false }, events)
  const token = await fs.readFile(path.join(temp, 'admin-setup-token'), 'utf8')
  const response = await http.server.inject({
    method: 'POST',
    url: '/api/auth/setup',
    headers: { host: '127.0.0.1:3210', origin },
    payload: { token, password },
  })
  expect(response.statusCode).toBe(200)
  cookie = String(response.headers['set-cookie']).split(';')[0]
  csrf = response.json<{ csrf: string }>().csrf
})

afterEach(async () => {
  await http.close()
  await core.shutdown()
  vi.restoreAllMocks()
  await fs.rm(temp, { recursive: true, force: true })
})

function headers() {
  return {
    host: '127.0.0.1:3210',
    origin,
    cookie,
    'x-csrf-token': csrf,
    'x-gate-instance': http.instance,
  }
}

function responseCookies(response: {
  headers: { 'set-cookie'?: string | string[] | number }
}): string {
  const values = response.headers['set-cookie']
  return (Array.isArray(values) ? values : [String(values)])
    .map((value) => value.split(';')[0])
    .join('; ')
}

async function rememberLogin() {
  const response = await http.server.inject({
    method: 'POST',
    url: '/api/auth/login',
    headers: headers(),
    payload: { password, remember: true },
  })
  expect(response.statusCode).toBe(200)
  return { response, cookies: responseCookies(response) }
}

async function restartHttp(publicOrigin?: string) {
  await http.close()
  http = await createHttpServer(
    core,
    {
      host: '127.0.0.1',
      port: 3210,
      allowRemote: false,
      publicOrigin,
    },
    events,
  )
}

async function command(name: string, input?: unknown, requestId = randomUUID()) {
  return http.server.inject({
    method: 'POST',
    url: `/api/commands/${name}`,
    headers: headers(),
    payload: { requestId, input },
  })
}

async function finish(response: Awaited<ReturnType<typeof command>>) {
  expect(response.statusCode).toBe(202)
  const { operation } = response.json<{ operation: { id: string } }>()
  let result: { operation: { status: string; result?: unknown } } | undefined
  await vi.waitFor(async () => {
    const status = await http.server.inject({
      url: `/api/operations/${operation.id}`,
      headers: headers(),
    })
    result = status.json<typeof result>()
    expect(result?.operation.status).not.toBe('running')
  })

  return result!.operation
}

describe('authenticated HTTP transport over real application commands', () => {
  it('remembers an opted-in browser across restart using hashed device credentials, but not as API authorization', async () => {
    const { response, cookies } = await rememberLogin()
    expect(String(response.headers['set-cookie'])).toContain('Max-Age=2592000')
    const token = /gate_remember=([a-f0-9]{64})/.exec(cookies)![1]
    const directory = path.join(temp, 'remembered-devices')
    const files = await fs.readdir(directory)
    expect(files).toHaveLength(1)
    const record = await fs.readFile(path.join(directory, files[0]), 'utf8')
    expect(record).not.toContain(token)
    expect(record).not.toContain(password)
    const instance = http.instance
    await restartHttp()
    expect(
      (
        await http.server.inject({
          url: '/api/snapshot',
          headers: { ...headers(), cookie: cookies },
        })
      ).statusCode,
    ).toBe(401)
    const restored = await http.server.inject({
      url: '/api/auth/session',
      headers: { ...headers(), cookie: cookies },
    })
    expect(restored.statusCode).toBe(200)
    expect(restored.json<{ instance: string }>().instance).not.toBe(instance)
    const session = responseCookies(restored)
    expect(
      (
        await http.server.inject({
          url: '/api/snapshot',
          headers: { ...headers(), cookie: session },
        })
      ).statusCode,
    ).toBe(200)
    expect(
      (
        await http.server.inject({
          method: 'POST',
          url: '/api/commands/server.start',
          headers: { ...headers(), cookie: session, 'x-csrf-token': 'stale-csrf' },
          payload: { requestId: randomUUID() },
        })
      ).statusCode,
    ).toBe(403)
  })

  it('revokes persistent login and all sessions of the remembered device on logout', async () => {
    const { cookies, response } = await rememberLogin()
    const rememberedOnly = cookies
      .split('; ')
      .filter((part) => part.startsWith('gate_remember='))
      .join('; ')
    const second = await http.server.inject({
      url: '/api/auth/session',
      headers: { ...headers(), cookie: rememberedOnly },
    })
    expect(second.statusCode).toBe(200)
    const logout = await http.server.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: {
        ...headers(),
        cookie: cookies,
        'x-csrf-token': response.json<{ csrf: string }>().csrf,
      },
    })
    expect(logout.statusCode).toBe(200)
    expect(String(logout.headers['set-cookie'])).toContain('gate_remember=;')
    expect(await fs.readdir(path.join(temp, 'remembered-devices'))).toEqual([])
    expect(
      (
        await http.server.inject({
          url: '/api/snapshot',
          headers: { ...headers(), cookie: responseCookies(second) },
        })
      ).statusCode,
    ).toBe(401)
    await restartHttp()
    expect(
      (
        await http.server.inject({
          url: '/api/auth/session',
          headers: { ...headers(), cookie: cookies },
        })
      ).statusCode,
    ).toBe(401)
  })

  it('does not persist ordinary sessions and expires remembered credentials after 30 days', async () => {
    expect(await fs.readdir(temp)).not.toContain('remembered-devices')
    const { cookies } = await rememberLogin()
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + 30 * 24 * 3600_000 + 1)
    expect(
      (
        await http.server.inject({
          url: '/api/auth/session',
          headers: { ...headers(), cookie: cookies },
        })
      ).statusCode,
    ).toBe(401)
  })

  it('binds persistent login to the exact origin and administrator credentials', async () => {
    const { cookies } = await rememberLogin()
    await restartHttp('https://gate.example')
    expect(
      (
        await http.server.inject({
          url: '/api/auth/session',
          headers: { host: 'gate.example', cookie: cookies },
        })
      ).statusCode,
    ).toBe(401)
    await http.close()
    await fs.writeFile(
      path.join(temp, 'admin.json'),
      JSON.stringify({ version: 1, salt: 'a'.repeat(32), hash: 'b'.repeat(128) }),
    )
    http = await createHttpServer(
      core,
      { host: '127.0.0.1', port: 3210, allowRemote: false },
      events,
    )
    expect(
      (
        await http.server.inject({
          url: '/api/auth/session',
          headers: { ...headers(), cookie: cookies },
        })
      ).statusCode,
    ).toBe(401)
  })

  it('fails closed on corrupted device records without treating them as credentials', async () => {
    const { cookies } = await rememberLogin()
    const directory = path.join(temp, 'remembered-devices')
    const [file] = await fs.readdir(directory)
    await fs.writeFile(path.join(directory, file), '{broken')
    await restartHttp()
    expect(
      (
        await http.server.inject({
          url: '/api/auth/session',
          headers: { ...headers(), cookie: cookies },
        })
      ).statusCode,
    ).toBe(401)
    expect(await fs.readFile(path.join(directory, file), 'utf8')).toBe('{broken')
  })

  it('creates the first admin through the private capability without relaxing the HTTP token requirement', async () => {
    await http.close()
    await fs.unlink(path.join(temp, 'admin.json'))
    http = await createHttpServer(
      core,
      { host: '127.0.0.1', port: 3210, allowRemote: false },
      events,
    )
    expect(http.adminConfigured()).toBe(false)
    expect(
      (
        await http.server.inject({
          method: 'POST',
          url: '/api/auth/setup',
          headers: headers(),
          payload: { password },
        })
      ).statusCode,
    ).toBe(400)
    await expect(http.setupAdmin('short')).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    await http.setupAdmin('native-private-пароль')
    expect(http.adminConfigured()).toBe(true)
    await expect(http.setupAdmin(password)).rejects.toMatchObject({ code: 'UNAUTHORIZED' })
    const login = await http.server.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: headers(),
      payload: { password: 'native-private-пароль' },
    })
    expect(login.statusCode).toBe(200)
    expect(await fs.readdir(temp)).not.toContain('admin-setup-token')
    expect(await fs.readFile(path.join(temp, 'admin.json'), 'utf8')).not.toContain(
      'native-private-пароль',
    )
  })

  it('does not expose native setup for an explicitly remote origin', async () => {
    await restartHttp('https://gate.example')
    await expect(http.setupAdmin(password)).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('keeps backend health separate from game readiness and enforces Host, Origin and authentication', async () => {
    const health = await http.server.inject({ url: '/health', headers: { host: '127.0.0.1:3210' } })
    expect(health.json()).toEqual({ service: 'gate-backend', ready: true, instance: http.instance })
    expect(core.server.state.ready).toBe(false)
    for (const url of [
      '/api/snapshot',
      '/api/read/web.configuration.get',
      '/api/events?after=0',
      `/api/operations/${randomUUID()}`,
    ]) {
      expect(
        (await http.server.inject({ url, headers: { host: '127.0.0.1:3210' } })).statusCode,
      ).toBe(401)
    }
    for (const changed of [
      { host: 'evil.example' },
      { origin: 'https://evil.example' },
      { 'sec-fetch-site': 'cross-site' },
    ]) {
      expect(
        (await http.server.inject({ url: '/api/snapshot', headers: { ...headers(), ...changed } }))
          .statusCode,
      ).toBe(403)
    }
    const noCsrf = { ...headers(), 'x-csrf-token': 'wrong' }
    expect(
      (
        await http.server.inject({
          method: 'POST',
          url: '/api/commands/server.start',
          headers: noCsrf,
          payload: { requestId: randomUUID() },
        })
      ).statusCode,
    ).toBe(403)
  })

  it('sets session cookies, persists only a password hash, rotates login and revokes logout', async () => {
    const credentials = await fs.readFile(path.join(temp, 'admin.json'), 'utf8')
    expect(credentials).not.toContain(password)
    await expect(fs.stat(path.join(temp, 'admin-setup-token'))).rejects.toThrow()
    const login = await http.server.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: headers(),
      payload: { password },
    })
    expect(login.statusCode).toBe(200)
    expect(String(login.headers['set-cookie'])).toContain('HttpOnly; SameSite=Strict')
    expect(String(login.headers['set-cookie'])).not.toContain(cookie)
    expect(
      (await http.server.inject({ method: 'POST', url: '/api/auth/logout', headers: headers() }))
        .statusCode,
    ).toBe(200)
    expect(
      (await http.server.inject({ url: '/api/snapshot', headers: headers() })).statusCode,
    ).toBe(401)
  })

  it('keeps admin credentials across restart but invalidates sessions and runtime IDs', async () => {
    const instance = http.instance
    await http.close()
    http = await createHttpServer(
      core,
      { host: '127.0.0.1', port: 3210, allowRemote: false },
      events,
    )
    expect(http.instance).not.toBe(instance)
    expect(
      (await http.server.inject({ url: '/api/auth/session', headers: headers() })).statusCode,
    ).toBe(401)
    const login = await http.server.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: headers(),
      payload: { password },
    })
    expect(login.statusCode).toBe(200)
    expect(
      (
        await http.server.inject({
          method: 'POST',
          url: '/api/auth/setup',
          headers: headers(),
          payload: { password, token: 'a'.repeat(64) },
        })
      ).statusCode,
    ).toBe(401)
  })

  it('never returns game passwords and preserves locked envelopes during ordinary config saves', async () => {
    const secret = 'game-fixture-secret'
    expect(
      await finish(await command('web.password.change', { action: 'replace', value: secret })),
    ).toMatchObject({ status: 'succeeded' })
    const snapshot = await http.server.inject({ url: '/api/snapshot', headers: headers() })
    expect(snapshot.body).not.toContain(secret)
    expect(snapshot.body).not.toContain('ciphertext')
    expect(snapshot.body).not.toContain('"password":')
    const envelope = core.settings.data.secret
    await core.settings.commit({
      ...core.settings.data,
      secret: { provider: 'unavailable', ciphertext: 'YQ==' },
    })
    await core.settings.load()
    const { password: _ignored, ...config } = defaultServerConfig
    expect(_ignored).toBe('')
    expect(
      await finish(await command('web.configuration.save', { ...config, name: 'Changed fixture' })),
    ).toMatchObject({ status: 'succeeded' })
    expect(core.settings.secretLocked).toBe(true)
    expect(core.settings.data.secret).not.toEqual(envelope)
    expect(core.settings.data.secret?.provider).toBe('unavailable')
    expect(await finish(await command('web.password.change', { action: 'keep' }))).toMatchObject({
      status: 'succeeded',
    })
    expect(core.settings.secretLocked).toBe(true)
    expect(
      await finish(await command('web.password.change', { action: 'clear', confirmed: true })),
    ).toMatchObject({ status: 'succeeded' })
    expect(core.settings.secretLocked).toBe(false)
    expect(core.settings.data.secret).toBeNull()
    const read = await http.server.inject({
      url: '/api/read/web.configuration.get',
      headers: headers(),
    })
    expect(read.json<{ data: PublicConfig }>().data.passwordSet).toBe(false)
  })

  it('validates before execution, denies desktop and internal commands, and limits JSON bodies', async () => {
    const run = vi.spyOn(core, 'start')
    expect((await command('server.start', { path: 'C:/arbitrary' })).statusCode).toBe(400)
    expect(run).not.toHaveBeenCalled()
    for (const name of [
      'server.autorestart',
      'configuration.get',
      'configuration.save',
      'worlds.import',
      'installation.selectDirectory',
      'logs.export',
      'app.snapshot',
    ]) {
      expect((await command(name)).statusCode).toBe(400)
    }
    expect((await command('web.password.change', { action: 'clear' })).statusCode).toBe(400)
    expect((await command('web.configuration.save', { ...defaultServerConfig })).statusCode).toBe(
      400,
    )
    expect((await command('server.start', 'x'.repeat(70_000))).statusCode).toBe(413)
    const { password: _ignored, ...config } = defaultServerConfig
    expect(_ignored).toBe('')
    expect(
      (await command('web.configuration.save', { ...config, queryPort: config.port })).statusCode,
    ).toBe(400)
  })

  it('deduplicates a lost-response retry, rejects conflicting reuse and stale runtime IDs', async () => {
    const save = vi.spyOn(core.settings, 'changePassword')
    const requestId = randomUUID()
    const input = { action: 'replace', value: 'deduplicated-fixture' }
    const first = await command('web.password.change', input, requestId)
    await finish(first)
    const again = await command('web.password.change', input, requestId)
    expect(again.json<{ operation: { id: string } }>().operation.id).toEqual(
      first.json<{ operation: { id: string } }>().operation.id,
    )
    expect(save).toHaveBeenCalledOnce()
    const recovered = await http.server.inject({
      url: `/api/requests/${requestId}`,
      headers: headers(),
    })
    expect(recovered.json<{ operation: { id: string } }>().operation.id).toBe(
      first.json<{ operation: { id: string } }>().operation.id,
    )
    expect((await command('web.password.change', { action: 'keep' }, requestId)).statusCode).toBe(
      409,
    )
    expect(
      (
        await http.server.inject({
          method: 'POST',
          url: '/api/commands/server.start',
          headers: { ...headers(), 'x-gate-instance': randomUUID() },
          payload: { requestId: randomUUID() },
        })
      ).statusCode,
    ).toBe(409)
  })

  it('rechecks stopped state for confirmed destructive requests without touching saves', async () => {
    const remove = vi.spyOn(core.worlds, 'delete')
    vi.spyOn(core.server, 'ensureStopped').mockRejectedValue(new Error('fixture external process'))
    expect((await command('web.worlds.delete', { id: 'FixtureWorld' })).statusCode).toBe(400)
    expect(
      await finish(await command('web.worlds.delete', { id: 'FixtureWorld', confirmed: true })),
    ).toMatchObject({ status: 'failed' })
    expect(remove).not.toHaveBeenCalled()
  })

  it('uses Secure cookies for an explicitly configured HTTPS proxy origin', async () => {
    await http.close()
    http = await createHttpServer(
      core,
      { host: '127.0.0.1', port: 3210, allowRemote: false, publicOrigin: 'https://gate.example' },
      events,
    )
    const login = await http.server.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { host: 'gate.example', origin: 'https://gate.example' },
      payload: { password, remember: true },
    })
    expect(login.statusCode).toBe(200)
    expect(String(login.headers['set-cookie'])).toContain('; Secure')
    const setCookies = login.headers['set-cookie']
    expect(Array.isArray(setCookies)).toBe(true)
    if (!Array.isArray(setCookies)) throw new Error('Missing session and remember cookies')
    expect(setCookies.every((value) => value.endsWith('; Secure'))).toBe(true)
    expect((await http.server.inject({ url: '/health', headers: headers() })).statusCode).toBe(403)
  })

  it('shares the write lock across tabs while reads and cancellation remain available', async () => {
    let release: (() => void) | undefined
    vi.spyOn(core, 'install').mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    const cancel = vi.spyOn(core.steam, 'cancel').mockImplementation(() => {
      release!()
    })
    vi.spyOn(core.server, 'ensureStopped').mockResolvedValue(undefined)
    const install = await command('installation.update')
    await vi.waitFor(() => expect(release).toBeDefined())
    expect(await finish(await command('web.password.change', { action: 'keep' }))).toMatchObject({
      result: { ok: false, error: { code: 'BUSY', details: '' } },
    })
    expect(
      (await http.server.inject({ url: '/api/read/server.getStatus', headers: headers() }))
        .statusCode,
    ).toBe(200)
    const operationId = install.json<{ operation: { id: string } }>().operation.id
    await finish(
      await http.server.inject({
        method: 'POST',
        url: `/api/operations/${operationId}/cancel`,
        headers: headers(),
        payload: { requestId: randomUUID() },
      }),
    )
    expect(cancel).toHaveBeenCalledOnce()
    expect(await finish(install)).toMatchObject({ status: 'succeeded' })
  })

  it('sanitizes errors without echoing submitted secrets, paths or stack traces', async () => {
    const secret = 'new-private-game-fixture'
    vi.spyOn(core.settings, 'changePassword').mockRejectedValue(new Error(`C:/private/${secret}`))
    const operation = await finish(
      await command('web.password.change', { action: 'replace', value: secret }),
    )
    expect(operation).toMatchObject({
      status: 'failed',
      result: { ok: false, error: { details: '' } },
    })
    expect(JSON.stringify(operation)).not.toContain(secret)
    expect(JSON.stringify(core.logs.lines)).not.toContain(secret)
  })

  it('rate limits authentication attempts and requires explicit remote configuration', async () => {
    for (let index = 0; index < 4; index++) {
      expect(
        (
          await http.server.inject({
            method: 'POST',
            url: '/api/auth/login',
            headers: headers(),
            payload: { password: 'wrong-fixture-password' },
          })
        ).statusCode,
      ).toBe(401)
    }
    expect(
      (
        await http.server.inject({
          method: 'POST',
          url: '/api/auth/login',
          headers: headers(),
          payload: { password },
        })
      ).statusCode,
    ).toBe(429)
    expect(
      backendConfigurationSchema.safeParse({ dataDirectory: temp, http: { host: '0.0.0.0' } })
        .success,
    ).toBe(false)
    expect(
      backendConfigurationSchema.safeParse({
        dataDirectory: temp,
        http: { host: '0.0.0.0', allowRemote: true, publicOrigin: 'https://gate.example' },
      }).success,
    ).toBe(true)
  })

  it('streams authenticated events over an actual loopback connection and asks stale clients to resync', async () => {
    await http.server.listen({ host: '127.0.0.1', port: 0 })
    const address = http.server.server.address()
    expect(address && typeof address !== 'string').toBe(true)
    if (!address || typeof address === 'string') {
      throw new Error('Missing fixture listener')
    }
    const snapshot = await http.server.inject({ url: '/api/snapshot', headers: headers() })
    const { sequence } = snapshot.json<{ sequence: number }>()
    events.emit('progress', { active: true, stage: 'fixture replay' })
    const response = await new Promise<IncomingMessage>((resolve, reject) => {
      const request = httpRequest(
        `http://127.0.0.1:${address.port}/api/events?instance=${http.instance}&after=${sequence}`,
        { headers: headers(), timeout: 5000 },
        resolve,
      )
      request.once('error', reject)
      request.end()
    })
    expect(response.statusCode).toBe(200)
    expect(response.headers['content-type']).toBe('text/event-stream')
    let text = ''
    response.on('data', (data: Buffer) => {
      text += data.toString()
    })
    await vi.waitFor(() => expect(text).toContain('fixture replay'))
    events.emit('progress', { active: false, stage: 'fixture live' })
    await vi.waitFor(() => expect(text).toContain('fixture live'))
    response.destroy()
    const stale = await http.server.inject({
      url: `/api/events?instance=${randomUUID()}&after=0`,
      headers: headers(),
    })
    expect(stale.statusCode).toBe(409)
  })
})
