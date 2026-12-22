import natUpnp, { type Mapping } from 'nat-upnp'
import { afterEach, beforeEach, describe, expect, it, type Mocked, vi } from 'vitest'

import { UPnPService } from '../src/main/network/upnp'
import { withUpnp } from '../src/main/network/upnp-client'

vi.mock('nat-upnp', () => ({ default: { createClient: vi.fn() } }))

type Client = ReturnType<typeof natUpnp.createClient>
let service: UPnPService
let mappings: Mapping[]
let client: Mocked<Client>
const config = { port: 7777, queryPort: 27015, lanOnly: false }

beforeEach(() => {
  vi.useFakeTimers()
  mappings = []
  client = {
    getMappings: vi.fn<Client['getMappings']>((_options, done) => done(null, [...mappings])),
    portMapping: vi.fn<Client['portMapping']>((options, done) => {
      mappings = mappings.filter((mapping) => mapping.public.port !== options.public)
      mappings.push({
        public: { port: options.public },
        private: { port: options.private, host: '192.168.1.2' },
        local: true,
        protocol: options.protocol,
        description: options.description,
      })
      done()
    }),
    portUnmapping: vi.fn<Client['portUnmapping']>((options, done) => {
      mappings = mappings.filter((mapping) => mapping.public.port !== options.public)
      done()
    }),
    externalIp: vi.fn<Client['externalIp']>((done) => done(null, '203.0.113.1')),
    close: vi.fn(),
  }
  vi.mocked(natUpnp.createClient).mockReturnValue(client)
  service = new UPnPService()
})

afterEach(() => {
  service.dispose()
  vi.useRealTimers()
  vi.clearAllMocks()
})

describe('UPnP lifecycle with a simulated router', () => {
  it('maps UDP ports with finite leases, renews, and removes owned rules on stop', async () => {
    service.start(config)
    expect(service.snapshot.upnpStatus).toBe('checking')
    await vi.advanceTimersByTimeAsync(0)
    expect(service.snapshot).toMatchObject({
      upnpStatus: 'upnp',
      mappedPorts: [7777, 27015],
      externalIP: '203.0.113.1',
    })
    expect(client.portMapping.mock.calls[0][0]).toMatchObject({ protocol: 'UDP', ttl: 120 })
    await vi.advanceTimersByTimeAsync(60_000)
    expect(client.portMapping.mock.calls).toHaveLength(4)
    service.stop()
    expect(service.snapshot.upnpStatus).toBe('none')
    await vi.advanceTimersByTimeAsync(0)
    expect(mappings).toEqual([])
    await vi.advanceTimersByTimeAsync(120_000)
    expect(client.portMapping.mock.calls).toHaveLength(4)
  })

  it('never maps in LAN mode and deduplicates equal ports', async () => {
    service.start({ ...config, lanOnly: true })
    await vi.advanceTimersByTimeAsync(0)
    expect(natUpnp.createClient).not.toHaveBeenCalled()
    service.start({ ...config, queryPort: config.port })
    await vi.advanceTimersByTimeAsync(0)
    expect(client.portMapping.mock.calls).toHaveLength(1)
  })

  it('reports partial failure without overwriting or deleting foreign rules', async () => {
    mappings.push({
      public: { port: 7777 },
      private: { port: 7777, host: '192.168.1.3' },
      protocol: 'udp',
      local: false,
      description: 'Other application',
    })
    service.start(config)
    await vi.advanceTimersByTimeAsync(0)
    expect(service.snapshot).toMatchObject({ upnpStatus: 'failed', mappedPorts: [27015] })
    expect(client.portMapping.mock.calls).toHaveLength(1)
    service.stop()
    await vi.advanceTimersByTimeAsync(0)
    expect(mappings).toHaveLength(1)
    expect(mappings[0].description).toBe('Other application')
  })

  it('cancels an in-flight discovery before mapping and preserves the next start status', async () => {
    let complete: ((error: Error | null, mappings: Mapping[]) => void) | undefined
    client.getMappings.mockImplementationOnce((_options, done) => {
      complete = done
    })
    service.start(config)
    await vi.advanceTimersByTimeAsync(0)
    service.stop()
    complete!(null, [])
    await vi.advanceTimersByTimeAsync(0)
    expect(client.portMapping.mock.calls).toHaveLength(0)
    expect(service.snapshot.upnpStatus).toBe('none')
    service.start(config)
    await vi.advanceTimersByTimeAsync(0)
    expect(service.snapshot.upnpStatus).toBe('upnp')
  })

  it('keeps mapping success independent of external address lookup and stops renewal on dispose', async () => {
    client.externalIp.mockImplementation((done) => done(new Error('unavailable'), ''))
    service.start(config)
    await vi.advanceTimersByTimeAsync(0)
    expect(service.snapshot.upnpStatus).toBe('upnp')
    expect(service.snapshot.externalIP).toBeUndefined()
    service.dispose()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(client.portMapping.mock.calls).toHaveLength(2)
    expect(client.portUnmapping.mock.calls).toHaveLength(0)
  })

  it('bounds stalled client operations and closes the client', async () => {
    const result = withUpnp<string>(() => {})
    const assertion = expect(result).rejects.toThrow('timeout')
    await vi.advanceTimersByTimeAsync(5000)
    await assertion
    expect(client.close.mock.calls).toHaveLength(1)
  })
})
