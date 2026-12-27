import { randomUUID } from 'node:crypto'

import Fastify from 'fastify'
import { z } from 'zod'

import type { Application } from '../../main/application'
import type { HttpConfiguration } from '../configuration'
import { registerAuth } from './auth-routes'
import { AuthStore } from './auth-store'
import { registerCommands } from './command-routes'
import type { EventStream } from './events'
import { installSecurity } from './security'
import { Sessions } from './sessions'

export async function createHttpServer(
  core: Application,
  config: HttpConfiguration,
  events: EventStream,
) {
  const server = Fastify({
    logger: false,
    bodyLimit: 64 * 1024,
    requestTimeout: 15_000,
    connectionTimeout: 20_000,
    keepAliveTimeout: 5000,
    maxRequestsPerSocket: 1000,
    onProtoPoisoning: 'error',
    onConstructorPoisoning: 'error',
    trustProxy: false,
  })
  const origin = config.publicOrigin ?? `http://127.0.0.1:${config.port}`
  const store = new AuthStore(core.settings.root)

  await store.initialize()
  const auth = { store, sessions: new Sessions(), origin, instance: randomUUID() }

  installSecurity(server, origin)
  registerAuth(server, auth)
  const operations = registerCommands(server, core, auth, events)

  server.get('/health', () => ({ service: 'gate-backend', ready: true }))
  server.get('/api/events', (request, reply) => {
    const session = auth.sessions.get(request.headers.cookie)
    const query = z
      .object({ instance: z.string().uuid(), after: z.coerce.number().int().nonnegative() })
      .strict()
      .parse(request.query)
    const after = z.coerce
      .number()
      .int()
      .nonnegative()
      .parse(request.headers['last-event-id'] ?? query.after)

    if (query.instance !== auth.instance) {
      return reply.code(409).send({ resync: true })
    }

    // connect validates limits before hijacking; all authentication runs before headers.
    events.connect(reply.raw, after, () => auth.sessions.valid(session))
    reply.hijack()

    return reply
  })

  return {
    server,
    origin,
    instance: auth.instance,
    close: async () => {
      events.close()
      await server.close()
      await operations.drain()
    },
  }
}
