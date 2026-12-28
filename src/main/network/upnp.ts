import { randomUUID } from 'node:crypto'
import { isIPv4 } from 'node:net'

import type { Mapping } from 'nat-upnp'

import type { ServerConfig } from '../../shared/server'
import type { NetworkInfo } from '../../shared/types'
import { withUpnp } from './upnp-client'

const LEASE_SECONDS = 120
const RENEW_MS = 60_000

export class UPnPService {
  private owner = `GATE-${randomUUID()}`

  private ports = new Set<number>()

  private queue: Promise<void> = Promise.resolve()

  private timer?: ReturnType<typeof setInterval>

  private generation = 0

  private state: Pick<NetworkInfo, 'upnpStatus' | 'externalIP' | 'mappedPorts' | 'upnpMessage'> = {
    upnpStatus: 'none',
    mappedPorts: [],
  }

  get snapshot(): typeof this.state {
    return { ...this.state, mappedPorts: [...(this.state.mappedPorts ?? [])] }
  }

  start(config: Pick<ServerConfig, 'lanOnly' | 'port' | 'queryPort'>): void {
    this.stop()
    if (config.lanOnly) return
    const generation = this.generation
    const ports = [...new Set([config.port, config.queryPort])]

    const refresh = (): void => {
      this.queue = this.queue
        .then(async () => {
          if (generation !== this.generation) return
          await this.refresh(ports, generation)
        })
        .catch((error: unknown) => {
          if (generation !== this.generation) return
          this.state = { upnpStatus: 'failed', mappedPorts: [], upnpMessage: String(error) }
        })
    }

    this.state = { upnpStatus: 'checking', mappedPorts: [] }
    refresh()
    this.timer = setInterval(refresh, RENEW_MS)
    this.timer.unref()
  }

  private async map(port: number, generation: number): Promise<boolean> {
    const mappings = await withUpnp<Mapping[]>((client, done) => client.getMappings({}, done))
    const existing = mappings.find(
      (item) => item.public.port === port && item.protocol.toLowerCase() === 'udp',
    )

    if (
      existing &&
      !(existing.local && existing.description === this.owner && existing.private.port === port)
    ) {
      throw new Error(`UDP ${port}: правило уже принадлежит другому приложению`)
    }

    if (generation !== this.generation) return false
    // Track attempted mappings too: a timed-out request may have reached the router.
    this.ports.add(port)
    await withUpnp<void>((client, done) =>
      client.portMapping(
        {
          public: port,
          private: port,
          protocol: 'UDP',
          description: this.owner,
          ttl: LEASE_SECONDS,
        },
        (error) => done(error, undefined),
      ),
    )

    return true
  }

  private async refresh(ports: number[], generation: number): Promise<void> {
    const mappedPorts: number[] = []
    const errors: string[] = []

    for (const port of ports) {
      if (generation !== this.generation) return

      try {
        if (await this.map(port, generation)) mappedPorts.push(port)
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error))
      }
    }

    let externalIP: string | undefined

    if (generation !== this.generation) return

    try {
      const ip = await withUpnp<string>((client, done) => client.externalIp(done))

      if (isIPv4(ip)) externalIP = ip
    } catch {
      /* Mapping result is independent of address discovery. */
    }

    if (generation !== this.generation) return
    this.state = {
      upnpStatus: mappedPorts.length === ports.length ? 'upnp' : 'failed',
      mappedPorts,
      externalIP,
      upnpMessage: errors.join('; '),
    }
  }

  stop(): void {
    this.generation += 1
    if (this.timer) clearInterval(this.timer)
    this.timer = undefined
    this.state = { upnpStatus: 'none', mappedPorts: [] }
    this.queue = this.queue.then(() => this.removeOwned()).catch(() => {})
  }

  private async removeOwned(): Promise<void> {
    for (const port of this.ports) {
      try {
        const mappings = await withUpnp<Mapping[]>((client, done) => client.getMappings({}, done))
        const owned = mappings.some(
          (item) =>
            item.local &&
            item.description === this.owner &&
            item.public.port === port &&
            item.private.port === port &&
            item.protocol.toLowerCase() === 'udp',
        )

        if (owned)
          await withUpnp<void>((client, done) =>
            client.portUnmapping({ public: port, protocol: 'UDP' }, (error) =>
              done(error, undefined),
            ),
          )
      } catch {
        /* Finite leases expire if the router is unavailable. */
      }
    }

    this.ports.clear()
  }

  dispose(): void {
    this.generation += 1
    if (this.timer) clearInterval(this.timer)
    // The server may outlive the manager. Existing leases expire naturally.
  }
}
