// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { formConfig } from '../src/renderer/src/client/config'
import { snapshot, stopEvents, subscribe } from '../src/renderer/src/client/event-stream'
import { onRefresh, useConnection } from '../src/renderer/src/client/state'
import { http, HttpClient } from '../src/renderer/src/client/transport'
import { defaultServerConfig, defaultSettings } from '../src/shared/schemas'
import type { PublicSnapshot } from '../src/shared/web-contracts'

afterEach(() => {
  stopEvents()
  http.session = undefined
  vi.unstubAllGlobals()
})

class FixtureEventSource extends EventTarget {
  static latest: FixtureEventSource

  onopen?: () => void

  onerror?: () => void

  close = vi.fn()

  constructor(public url: string) {
    super()
    FixtureEventSource.latest = this
  }
}

describe('typed browser transport without preload', () => {
  it('submits installation without randomUUID and reconciles using the same UUID without replay', async () => {
    const getRandomValues = crypto.getRandomValues.bind(crypto)
    vi.stubGlobal('crypto', { getRandomValues })
    const result = { ok: true }
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Response lost'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ operation: { id: 'fixture', status: 'succeeded', result } })),
      )
    vi.stubGlobal('fetch', fetch)
    const client = new HttpClient()
    client.session = { csrf: 'csrf-fixture', instance: 'instance-fixture' }

    expect(await client.command('installation.install', undefined)).toEqual(result)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/commands/installation.install')
    const options = fetch.mock.calls[0]?.[1] as RequestInit
    if (typeof options.body !== 'string') throw new Error('Expected JSON request body')
    const body = JSON.parse(options.body) as { requestId: string }
    expect(body.requestId).toMatch(
      /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/,
    )
    expect(options.method).toBe('POST')
    expect(options.headers).toMatchObject({
      'X-CSRF-Token': 'csrf-fixture',
      'X-GATE-Instance': 'instance-fixture',
    })
    expect(fetch.mock.calls[1]?.[0]).toBe(`/api/requests/${body.requestId}`)
    expect((fetch.mock.calls[1]?.[1] as RequestInit).method).toBeUndefined()
  })

  it('refreshes runtime identity and CSRF after remembered-session recovery without replaying a mutation', async () => {
    vi.stubGlobal('EventSource', FixtureEventSource)
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            instance: 'old-runtime',
            sequence: 0,
            logSequence: 0,
            snapshot: {
              ok: true,
              data: { config: defaultServerConfig, app: {}, logs: [], metrics: [] },
            },
          }),
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ csrf: 'fresh-csrf', instance: 'new-runtime' })),
      )
    vi.stubGlobal('fetch', fetch)
    http.session = { csrf: 'old-csrf', instance: 'old-runtime' }
    const refresh = vi.fn()
    const off = onRefresh(refresh)
    await snapshot()
    const source = FixtureEventSource.latest
    source.onerror?.()
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce())
    expect(http.session).toEqual({ csrf: 'fresh-csrf', instance: 'new-runtime' })
    expect(source.close).toHaveBeenCalledOnce()
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[1]?.[0]).toBe('/api/auth/session')
    for (const call of fetch.mock.calls) {
      expect((call[1] as RequestInit).method).toBeUndefined()
    }
    off()
  })

  it('uses the snapshot cursor and log watermark, ignores duplicate SSE IDs and requests resync without mutations', async () => {
    const data: PublicSnapshot = {
      config: { ...defaultServerConfig, passwordSet: true, passwordLocked: false },
      server: { status: 'stopped', ready: false, restartAttempt: 0 },
      settings: defaultSettings,
      installation: {
        directory: null,
        installed: false,
        steamcmd: false,
        freeBytes: null,
        sizeBytes: null,
        buildId: null,
        updatedAt: null,
      },
      progress: { active: false, stage: 'idle' },
      logs: [],
      metrics: [],
      app: {
        version: 'fixture',
        userData: 'fixture',
        backupDirectory: 'fixture',
        secureStorage: true,
        secretLocked: false,
        settingsRecovered: false,
        platform: 'win32',
      },
    }
    vi.stubGlobal('EventSource', FixtureEventSource)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            instance: 'fixture',
            sequence: 4,
            logSequence: 9,
            snapshot: { ok: true, data },
          }),
          { status: 200 },
        ),
      ),
    )
    const logs = vi.fn()
    const refresh = vi.fn()
    const off = subscribe('logs', logs)
    const offRefresh = onRefresh(refresh)
    expect(await snapshot()).toMatchObject({ ok: true, data: { config: { password: '' } } })
    const source = FixtureEventSource.latest
    expect(source.url).toBe('/api/events?instance=fixture&after=4')
    const event = new MessageEvent('logs', {
      lastEventId: '5',
      data: JSON.stringify([{ id: 9 }, { id: 10 }]),
    })
    source.dispatchEvent(event)
    source.dispatchEvent(event)
    expect(logs).toHaveBeenCalledOnce()
    expect(logs).toHaveBeenCalledWith([{ id: 10 }])
    source.dispatchEvent(new Event('resync'))
    expect(source.close).toHaveBeenCalledOnce()
    expect(refresh).toHaveBeenCalledOnce()
    off()
    offRefresh()
  })
  it('does not carry password flags into the strict configuration form', () => {
    const config = formConfig({ ...defaultServerConfig, passwordSet: true, passwordLocked: true })
    expect(config).toEqual(defaultServerConfig)
    expect(Object.keys(config)).not.toContain('passwordSet')
  })

  it('reconciles a lost mutation response with GET rather than another POST', async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Network failed'))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            operation: {
              id: 'fixture',
              status: 'succeeded',
              result: { ok: true, data: { passwordSet: true } },
            },
          }),
          { status: 200 },
        ),
      )
    vi.stubGlobal('fetch', fetch)
    const client = new HttpClient()
    client.session = { csrf: 'csrf-fixture', instance: 'instance-fixture' }
    expect(await client.command('web.password.change', { action: 'keep' })).toMatchObject({
      ok: true,
    })
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[0]?.[0]).toBe('/api/commands/web.password.change')
    expect(String(fetch.mock.calls[1]?.[0])).toMatch(/^\/api\/requests\//)
    const options = fetch.mock.calls[0]?.[1] as RequestInit
    expect(options.method).toBe('POST')
    expect(options.credentials).toBe('same-origin')
    expect(options.headers).toMatchObject({
      'X-CSRF-Token': 'csrf-fixture',
      'X-GATE-Instance': 'instance-fixture',
    })
  })

  it('keeps a definite rejection distinct from a lost response and never retries the command', async () => {
    const result = {
      ok: false,
      error: { code: 'INSTANCE_CHANGED', message: 'Request rejected.', details: '' },
    }
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(result), { status: 409 }))
    vi.stubGlobal('fetch', fetch)
    expect(await new HttpClient().command('server.start', undefined)).toEqual(result)
    expect(fetch).toHaveBeenCalledOnce()
  })

  it('requires a fresh login on expiry without replaying a mutation', async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: false,
          error: { code: 'UNAUTHORIZED', message: 'Request rejected.', details: '' },
        }),
        { status: 401 },
      ),
    )
    vi.stubGlobal('fetch', fetch)
    useConnection.setState({ authenticated: true, status: 'connected' })
    await new HttpClient().command('server.start', undefined)
    expect(useConnection.getState()).toMatchObject({ authenticated: false, status: 'expired' })
    expect(fetch).toHaveBeenCalledOnce()
  })
})
