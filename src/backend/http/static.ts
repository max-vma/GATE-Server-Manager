import fs from 'node:fs/promises'

import staticFiles from '@fastify/static'
import type { FastifyInstance } from 'fastify'

import { rejectLinks } from '../../main/infra/filesystem'

export async function registerWeb(server: FastifyInstance, directory: string): Promise<void> {
  await rejectLinks(directory)
  await fs.access(directory)
  await server.register(staticFiles, {
    root: directory,
    index: 'index.html',
    dotfiles: 'deny',
    setHeaders: (response) => {
      response.header('Cache-Control', 'no-store')
      response.header(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      )
    },
  })
  server.setNotFoundHandler((request, reply) => {
    if (
      request.method === 'GET' &&
      !request.url.startsWith('/api/') &&
      !request.url.includes('.') &&
      request.headers.accept?.includes('text/html')
    ) {
      return reply.sendFile('index.html')
    }

    return reply
      .code(404)
      .send({ ok: false, error: { code: 'NOT_FOUND', message: 'Not found.', details: '' } })
  })
}
