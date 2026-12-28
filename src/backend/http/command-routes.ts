import type { FastifyInstance } from 'fastify'
import { z } from 'zod'

import type { Application } from '../../main/application'
import { publicProgress, publicSnapshot } from '../../main/commands/web-handlers'
import { invariant } from '../../main/utils/errors'
import { type WebCommand, webCommandPolicy, webInputs } from '../../shared/web-contracts'
import type { AuthContext } from './auth-routes'
import type { EventStream } from './events'
import { Operations } from './operations'
import { httpStatus, safeResult } from './security'

const commandSchema = z.enum(Object.keys(webInputs) as [WebCommand, ...WebCommand[]])
const paramsSchema = z.object({ command: commandSchema }).strict()
const bodySchema = z
  .object({ requestId: z.string().uuid(), input: z.unknown().optional() })
  .strict()
const operationParams = z.object({ id: z.string().uuid() }).strict()

export function registerCommands(
  server: FastifyInstance,
  core: Application,
  auth: AuthContext,
  events: EventStream,
): Operations {
  const operations = new Operations(
    (operation) => events.operation(operation),
    () => publicProgress(core.steam.progress),
  )
  const execute = async (command: WebCommand, input: unknown) =>
    safeResult(await core.commands.result(command, input))

  registerSnapshot(server, { core, auth, events, operations })
  server.get('/api/read/:command', async (request, reply) => {
    auth.sessions.get(request.headers.cookie)
    const { command } = paramsSchema.parse(request.params)

    invariant(!webCommandPolicy(command).mutates, 'FORBIDDEN', 'Use command endpoint.')
    const result = await execute(command, undefined)

    if (!result.ok) {
      reply.code(httpStatus(result.error.code))
    }

    return result
  })
  server.post('/api/commands/:command', (request, reply) => {
    const session = auth.sessions.get(request.headers.cookie)

    auth.sessions.csrf(session, request.headers['x-csrf-token'])
    invariant(
      request.headers['x-gate-instance'] === auth.instance,
      'INSTANCE_CHANGED',
      'Backend restarted.',
    )
    const { command } = paramsSchema.parse(request.params)
    const { requestId, input } = bodySchema.parse(request.body)

    invariant(webCommandPolicy(command).mutates, 'FORBIDDEN', 'Use read endpoint.')
    const parsed = webInputs[command].parse(input)
    const operation = operations.start(requestId, command, parsed, () => execute(command, parsed))

    reply.code(202)

    return { instance: auth.instance, operation }
  })
  server.get('/api/operations/:id', (request) => {
    auth.sessions.get(request.headers.cookie)
    const { id } = operationParams.parse(request.params)
    const operation = operations.get(id)

    return { instance: auth.instance, operation }
  })
  server.get('/api/requests/:id', (request) => {
    auth.sessions.get(request.headers.cookie)
    const { id } = operationParams.parse(request.params)

    return { instance: auth.instance, operation: operations.byRequest(id) }
  })
  registerCancellation(server, { auth, operations, core })

  return operations
}

function registerSnapshot(
  server: FastifyInstance,
  context: {
    core: Application
    auth: AuthContext
    events: EventStream
    operations: Operations
  },
): void {
  const { core, auth, events, operations } = context

  server.get('/api/snapshot', async (request) => {
    auth.sessions.get(request.headers.cookie)
    const installation = await core.commands.result('installation.get', undefined)
    const sequence = events.sequence
    const snapshot = installation.ok
      ? { ok: true as const, data: publicSnapshot(core, installation.data) }
      : safeResult(installation)

    return {
      instance: auth.instance,
      sequence,
      snapshot,
      logSequence: core.logs.lines.at(-1)?.id ?? 0,
      operations: operations.active(),
    }
  })
}

function registerCancellation(
  server: FastifyInstance,
  context: {
    auth: AuthContext
    operations: Operations
    core: Application
  },
): void {
  const { auth, operations, core } = context

  server.post('/api/operations/:id/cancel', (request, reply) => {
    const session = auth.sessions.get(request.headers.cookie)

    auth.sessions.csrf(session, request.headers['x-csrf-token'])
    invariant(
      request.headers['x-gate-instance'] === auth.instance,
      'INSTANCE_CHANGED',
      'Backend restarted.',
    )
    const { id } = operationParams.parse(request.params)
    const { requestId } = z.object({ requestId: z.string().uuid() }).strict().parse(request.body)
    const target = operations.get(id)

    invariant(target.cancellable, 'FORBIDDEN', 'Operation cannot be cancelled.')
    const operation = operations.start(
      requestId,
      'installation.cancel',
      { target: id },
      async () => {
        if (operations.get(id).status !== 'running') {
          return { ok: true, data: undefined }
        }

        return safeResult(await core.commands.result('installation.cancel', undefined))
      },
    )

    reply.code(202)

    return { instance: auth.instance, operation }
  })
}
