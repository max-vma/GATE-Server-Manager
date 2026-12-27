import type { FastifyInstance, FastifyReply } from 'fastify'
import { z } from 'zod'

import { invariant } from '../../main/utils/errors'
import type { AuthStore } from './auth-store'
import type { Session, Sessions } from './sessions'

const password = z.string().min(12).max(256)
const loginSchema = z.object({ password }).strict()
const setupSchema = loginSchema.extend({ token: z.string().regex(/^[a-f0-9]{64}$/) }).strict()

export interface AuthContext {
  store: AuthStore
  sessions: Sessions
  origin: string
  instance: string
}

function sendSession(reply: FastifyReply, session: Session, context: AuthContext): unknown {
  const secure = context.origin.startsWith('https:') ? '; Secure' : ''

  reply.header(
    'Set-Cookie',
    `gate_session=${session.id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=28800${secure}`,
  )

  return { csrf: session.csrf, expires: session.expires, instance: context.instance }
}

export function registerAuth(server: FastifyInstance, context: AuthContext): void {
  const { sessions, store } = context

  server.get('/api/auth', () => ({ configured: store.configured }))
  server.post('/api/auth/setup', async (request, reply) => {
    const input = setupSchema.parse(request.body)

    sessions.loginAttempt()

    try {
      await store.setup(input.token, input.password)

      return sendSession(reply, sessions.create(), context)
    } finally {
      sessions.loginFinished()
    }
  })
  server.post('/api/auth/login', async (request, reply) => {
    const input = loginSchema.parse(request.body)

    sessions.loginAttempt()

    try {
      invariant(await store.verify(input.password), 'UNAUTHORIZED', 'Authentication failed.')

      return sendSession(reply, sessions.create(), context)
    } finally {
      sessions.loginFinished()
    }
  })
  server.get('/api/auth/session', (request) => {
    const session = sessions.get(request.headers.cookie)

    return { csrf: session.csrf, expires: session.expires, instance: context.instance }
  })
  server.post('/api/auth/logout', (request, reply) => {
    const session = sessions.get(request.headers.cookie)

    sessions.csrf(session, request.headers['x-csrf-token'])
    sessions.remove(session)
    reply.header('Set-Cookie', 'gate_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0')

    return { ok: true }
  })
}
