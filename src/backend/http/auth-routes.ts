import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import { invariant } from '../../main/utils/errors'
import { clearCookies, loginSession, revokeDevice, sendSession } from './auth-cookies'
import type { AuthStore } from './auth-store'
import type { RememberedDevices } from './remembered-devices'
import { cookieValue, type Sessions } from './sessions'

const password = z.string().min(12).max(256)
const loginSchema = z.object({ password, remember: z.boolean().default(false) }).strict()
const setupSchema = loginSchema.extend({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict()

export interface AuthContext {
  store: AuthStore
  sessions: Sessions
  origin: string
  instance: string
  devices: RememberedDevices
}

export function registerAuth(server: FastifyInstance, context: AuthContext): void {
  const { sessions, store } = context

  server.get('/api/auth', () => ({ configured: store.configured }))
  server.post('/api/auth/setup', async (request, reply) => {
    const input = setupSchema.parse(request.body)

    sessions.loginAttempt()

    try {
      await store.setup(input.token, input.password)

      return await loginSession(context, reply, request.headers.cookie, input.remember)
    } finally {
      sessions.loginFinished()
    }
  })
  server.post('/api/auth/login', async (request, reply) => {
    const input = loginSchema.parse(request.body)

    sessions.loginAttempt()

    try {
      invariant(await store.verify(input.password), 'UNAUTHORIZED', 'Authentication failed.')

      return await loginSession(context, reply, request.headers.cookie, input.remember)
    } finally {
      sessions.loginFinished()
    }
  })
  server.get('/api/auth/session', async (request, reply) => {
    try {
      const session = sessions.get(request.headers.cookie)

      return { csrf: session.csrf, expires: session.expires, instance: context.instance }
    } catch {
      const revision = context.devices.revision
      const device = await context.devices.verify(
        cookieValue(request.headers.cookie, 'gate_remember'),
      )

      invariant(
        device && revision === context.devices.revision,
        'UNAUTHORIZED',
        'Authentication required.',
      )

      return sendSession(reply, sessions.create(device), context)
    }
  })
  server.post('/api/auth/logout', async (request, reply) => {
    const session = sessions.get(request.headers.cookie)

    sessions.csrf(session, request.headers['x-csrf-token'])
    await revokeDevice(context, request.headers.cookie)

    if (session.device) {
      await context.devices.removeId(session.device)
      sessions.removeDevice(session.device)
    }

    sessions.remove(session)
    clearCookies(reply, context.origin)

    return { ok: true }
  })
}
