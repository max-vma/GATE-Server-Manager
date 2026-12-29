import type { FastifyReply, FastifyRequest } from 'fastify'

import type { AuthContext } from './auth-routes'
import { REMEMBER_SECONDS } from './remembered-devices'
import { requestOrigin } from './security'
import { cookieValue, type Session } from './sessions'

function cookie(name: string, value: string, seconds: number, origin: string): string {
  const secure = origin.startsWith('https:') ? '; Secure' : ''

  return `${name}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${secure}`
}

export function sendSession(
  reply: FastifyReply,
  session: Session,
  context: AuthContext,
  origin: string,
): unknown {
  reply.header('Set-Cookie', cookie('gate_session', session.id, 28800, origin))

  return { csrf: session.csrf, expires: session.expires, instance: context.instance }
}

export async function revokeDevice(
  context: AuthContext,
  cookies: string | undefined,
): Promise<void> {
  const id = await context.devices.remove(cookieValue(cookies, 'gate_remember'))

  if (id) {
    context.sessions.removeDevice(id)
  }
}

export async function loginSession(
  context: AuthContext,
  request: FastifyRequest,
  reply: FastifyReply,
  remember: boolean,
): Promise<unknown> {
  const cookies = request.headers.cookie
  const origin = requestOrigin(request, context.port)

  await revokeDevice(context, cookies)
  const device = remember ? await context.devices.create(origin) : undefined
  const session = context.sessions.create(device?.id)
  const result = sendSession(reply, session, context, origin)

  reply.header(
    'Set-Cookie',
    cookie('gate_remember', device?.token ?? '', device ? REMEMBER_SECONDS : 0, origin),
  )

  return result
}

export function clearCookies(reply: FastifyReply, origin: string): void {
  reply.header('Set-Cookie', [
    cookie('gate_session', '', 0, origin),
    cookie('gate_remember', '', 0, origin),
  ])
}
