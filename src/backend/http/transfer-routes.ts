import { createReadStream } from 'node:fs'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'

import type { Application } from '../../main/application'
import { invariant } from '../../main/utils/errors'
import type { AuthContext } from './auth-routes'
import type { Operations } from './operations'
import { safeResult } from './security'
import { exportSchema, exportTransfer, importTransfer, transferKind } from './transfer-actions'
import { Transfers } from './transfers'

interface Context {
  core: Application
  auth: AuthContext
  operations: Operations
}

function authorize(request: FastifyRequest, auth: AuthContext): string {
  const session = auth.sessions.get(request.headers.cookie)

  auth.sessions.csrf(session, request.headers['x-csrf-token'])
  invariant(
    request.headers['x-gate-instance'] === auth.instance,
    'INSTANCE_CHANGED',
    'Backend restarted.',
  )

  return session.id
}

export async function registerTransfers(
  server: FastifyInstance,
  context: Context,
): Promise<Transfers> {
  const transfers = new Transfers(context.core.settings.root)

  await transfers.initialize()
  server.addContentTypeParser('application/octet-stream', (_request, stream, done) =>
    done(null, stream),
  )
  registerImports(server, context, transfers)
  registerExports(server, context, transfers)
  registerDownloads(server, context.auth, transfers)

  return transfers
}

function registerImports(server: FastifyInstance, context: Context, transfers: Transfers): void {
  const { core, auth, operations } = context

  server.post('/api/files/:kind/import', async (request, reply) => {
    authorize(request, auth)
    const kind = transferKind.parse((request.params as { kind: unknown }).kind)

    invariant(kind === 'sandbox' || kind === 'worlds', 'FORBIDDEN', 'Import kind rejected.')
    const limit = kind === 'sandbox' ? 2 * 1024 ** 2 : 256 * 1024 ** 2
    const declared = Number(request.headers['content-length'] ?? 0)

    invariant(
      Number.isSafeInteger(declared) && declared >= 0 && declared <= limit,
      'TRANSFER_LIMIT',
      'Upload exceeds limit.',
    )
    const requestId = z.string().uuid().parse(request.headers['x-request-id'])
    const file = transfers.allocate(kind === 'sandbox' ? 'ini' : 'zip')
    let accepted = false

    try {
      await transfers.receive(request.body, file, limit)
      operations.assertNew(requestId)
      const operation = operations.start(requestId, 'files.import', { kind }, async () => {
        try {
          return safeResult(
            await core.commands.fileTask('files.import', () => importTransfer(core, kind, file)),
          )
        } finally {
          await transfers.release(file)
        }
      })

      accepted = true
      reply.code(202)

      return { instance: auth.instance, operation }
    } finally {
      if (!accepted) {
        await transfers.release(file)
      }
    }
  })
}

function registerExports(server: FastifyInstance, context: Context, transfers: Transfers): void {
  const { core, auth, operations } = context

  server.post('/api/files/:kind/export', (request, reply) => {
    const owner = authorize(request, auth)
    const kind = transferKind.parse((request.params as { kind: unknown }).kind)
    const { requestId, id } = exportSchema.parse(request.body)
    const operation = operations.start(requestId, 'files.export', { kind, id, owner }, async () => {
      const extension = { sandbox: 'ini', logs: 'txt', worlds: 'zip', backups: 'zip' }[kind]
      const file = transfers.allocate(extension)

      try {
        return safeResult(
          await core.commands.fileTask(
            'files.export',
            async () => {
              await exportTransfer(core, kind, file, id)
              const downloadId = await transfers.publish(file, owner, `GATE-${kind}.${extension}`)

              return { downloadId }
            },
            kind === 'worlds' || kind === 'backups',
          ),
        )
      } finally {
        // publish transfers ownership to the download table; unpublished files are removed below.
        await transfers.discardUnpublished(file)
      }
    })

    reply.code(202)

    return { instance: auth.instance, operation }
  })
}

function registerDownloads(server: FastifyInstance, auth: AuthContext, transfers: Transfers): void {
  server.get('/api/downloads/:id', async (request, reply) => {
    const session = auth.sessions.get(request.headers.cookie)
    const id = z
      .string()
      .uuid()
      .parse((request.params as { id: unknown }).id)
    const download = transfers.take(id, session.id)
    const input = createReadStream(download.file)
    const guard = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        callback(auth.sessions.valid(session) ? null : new Error('Session expired.'), chunk)
      },
    })

    transfers.track(input)
    reply.raw.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${download.name}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    })
    reply.hijack()

    try {
      await pipeline(input, guard, reply.raw)
    } catch {
      reply.raw.destroy()
    } finally {
      await transfers.remove(id)
    }

    return reply
  })
}
