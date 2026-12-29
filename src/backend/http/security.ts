import { isIP } from 'node:net'

import type { FastifyInstance, FastifyRequest } from 'fastify'

import { AppError, invariant } from '../../main/utils/errors'
import type { Result } from '../../shared/types'

export function httpStatus(code: string): number {
  const codes: Record<string, number> = {
    UNAUTHORIZED: 401,
    CSRF: 403,
    FORBIDDEN: 403,
    NOT_FOUND: 404,
    REQUEST_CONFLICT: 409,
    INSTANCE_CHANGED: 409,
    BUSY: 409,
    RATE_LIMIT: 429,
    OPERATION_LIMIT: 429,
    VALIDATION: 400,
    TRANSFER_LIMIT: 413,
  }

  return codes[code] ?? 400
}

export function safeResult<T>(result: Result<T>): Result<T> {
  if (result.ok) {
    return result
  }

  // The core logs details locally, HTTP never exposes paths, stacks or submitted secrets.
  return { ok: false, error: { code: result.error.code, message: 'Command failed.', details: '' } }
}

function permittedHost(hostname: string): boolean {
  const value = hostname.replace(/^\[|\]$/g, '').toLowerCase()

  if (value === 'localhost' || value === '::1') return true
  if (isIP(value) !== 4) return false

  const [first, second] = value.split('.').map(Number)

  return (
    first === 127 ||
    first === 10 ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 168)
  )
}

export function requestOrigin(request: FastifyRequest, port: number): string {
  const host = request.headers.host

  invariant(typeof host === 'string' && host.length <= 255, 'FORBIDDEN', 'Host rejected.')

  let url: URL

  try {
    url = new URL(`http://${host}`)
  } catch {
    invariant(false, 'FORBIDDEN', 'Host rejected.')
  }

  invariant(
    !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash,
    'FORBIDDEN',
    'Host rejected.',
  )
  const requestPort = url.port ? Number(url.port) : 80

  invariant(requestPort === port, 'FORBIDDEN', 'Host port rejected.')
  invariant(permittedHost(url.hostname), 'FORBIDDEN', 'Host rejected.')

  return `http://${url.host}`
}

export function checkOrigin(request: FastifyRequest, port: number): string {
  const origin = requestOrigin(request, port)

  invariant(
    !request.headers.origin || request.headers.origin === origin,
    'FORBIDDEN',
    'Origin rejected.',
  )
  invariant(
    !request.headers['sec-fetch-site'] ||
      ['same-origin', 'none'].includes(String(request.headers['sec-fetch-site'])),
    'FORBIDDEN',
    'Cross-site request rejected.',
  )

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    invariant(request.headers.origin === origin, 'FORBIDDEN', 'Origin required.')
  }

  return origin
}

export function installSecurity(server: FastifyInstance, port: number): void {
  server.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
    checkOrigin(request, port)
  })
  server.setErrorHandler((error, _request, reply) => {
    const code = error instanceof AppError ? error.code : 'VALIDATION'
    const status =
      error instanceof Error && 'statusCode' in error && error.statusCode === 413
        ? 413
        : httpStatus(code)

    void reply
      .code(status)
      .send({ ok: false, error: { code, message: 'Request rejected.', details: '' } })
  })
}
