import type { FastifyReply } from 'fastify'

import type { AuthContext } from './auth-routes'
import { REMEMBER_SECONDS } from './remembered-devices'
import { cookieValue, type Session } from './sessions'

function cookie(name: string, value: string, seconds: number, origin: string): string {
  const secure = origin.startsWith('https:') ? '; Secure' : ''

  return `${name}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${seconds}${secure}`
}

export function sendSession(reply: FastifyReply, session: Session, context: AuthContext): unknown {
  reply.header('Set-Cookie', cookie('gate_session', session.id, 28800, context.origin))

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
  reply: FastifyReply,
  cookies: string | undefined,
  remember: boolean,
): Promise<unknown> {
  await revokeDevice(context, cookies)
  const device = remember ? await context.devices.create() : undefined
  const session = context.sessions.create(device?.id)
  const result = sendSession(reply, session, context)

  reply.header(
    'Set-Cookie',
    cookie('gate_remember', device?.token ?? '', device ? REMEMBER_SECONDS : 0, context.origin),
  )

  return result
}

export function clearCookies(reply: FastifyReply, origin: string): void {
  reply.header('Set-Cookie', [
    cookie('gate_session', '', 0, origin),
    cookie('gate_remember', '', 0, origin),
  ])
}
