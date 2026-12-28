import { randomUUID } from 'node:crypto'

import Fastify, { type FastifyInstance } from 'fastify'
import { z } from 'zod'

import type { Application } from '../../main/application'
import { exists } from '../../main/infra/filesystem'
import type { HttpConfiguration } from '../configuration'
import { type AuthContext, registerAuth } from './auth-routes'
import { AuthStore } from './auth-store'
import { registerCommands } from './command-routes'
import type { EventStream } from './events'
import { nativeAdmin } from './native-admin'
import { RememberedDevices } from './remembered-devices'
import { installSecurity } from './security'
import { Sessions } from './sessions'
import { registerWeb } from './static'
import { registerTransfers } from './transfer-routes'

export async function createHttpServer(
  core: Application,
  config: HttpConfiguration,
  events: EventStream,
  webDirectory?: string,
) {
  const server = createServer()
  const origin = config.publicOrigin ?? `http://127.0.0.1:${config.port}`
  const store = new AuthStore(core.settings.root)

  await store.initialize()
  const auth = {
    store,
    sessions: new Sessions(),
    origin,
    instance: randomUUID(),
    devices: new RememberedDevices(core.settings.root, origin, () => store.identity),
  }

  installSecurity(server, origin)
  registerAuth(server, auth)
  const operations = registerCommands(server, core, auth, events)
  const transfers = await registerTransfers(server, { core, auth, operations })

  try {
    if (webDirectory && (await exists(webDirectory))) {
      await registerWeb(server, webDirectory)
    } else {
      server.setNotFoundHandler((_request, reply) =>
        reply
          .code(404)
          .send({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found.', details: '' } }),
      )
    }
  } catch (error) {
    await transfers.close()
    await server.close()
    throw error
  }

  server.get('/health', () => ({ service: 'gate-backend', ready: true, instance: auth.instance }))
  registerEvents(server, auth, events)
  const native = nativeAdmin(store, config)

  return {
    server,
    origin,
    instance: auth.instance,
    adminConfigured: native.configured,
    setupAdmin: native.setup,
    close: async () => {
      const setupDrain = native.close()

      events.close()
      transfers.stop()
      await server.close().finally(() => setupDrain)
      await operations.drain()
      await transfers.close()
    },
  }
}

function createServer(): FastifyInstance {
  return Fastify({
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
}

function registerEvents(server: FastifyInstance, auth: AuthContext, events: EventStream): void {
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
}
