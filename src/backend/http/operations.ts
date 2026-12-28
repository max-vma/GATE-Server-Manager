import { createHash, randomUUID } from 'node:crypto'

import { invariant } from '../../main/utils/errors'
import type { InstallProgress, Result } from '../../shared/types'
import { type WebCommand, webCommandPolicy } from '../../shared/web-contracts'

export interface Operation {
  id: string
  requestId: string
  command: WebCommand | 'files.import' | 'files.export'
  status: 'running' | 'succeeded' | 'failed'
  cancellable: boolean
  result?: Result<unknown>
  progress?: InstallProgress
}

interface Entry {
  fingerprint: string
  operation: Operation
}

export class Operations {
  private requests = new Map<string, Entry>()

  private items = new Map<string, Operation>()

  private tasks = new Set<Promise<void>>()

  private resultBytes = 0

  constructor(
    private publish: (operation: Operation) => void,
    private progress: () => InstallProgress,
  ) {}

  start(
    requestId: string,
    command: Operation['command'],
    input: unknown,
    execute: () => Promise<Result<unknown>>,
  ): Operation {
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([command, input]))
      .digest('hex')
    const previous = this.requests.get(requestId)

    if (previous) {
      invariant(
        previous.fingerprint === fingerprint,
        'REQUEST_CONFLICT',
        'Request ID already used.',
      )

      return previous.operation
    }

    // Never evict deduplication records within this runtime. Fail closed when full.
    const cancelling = command === 'installation.cancel'

    invariant(
      this.items.size < (cancelling ? 1001 : 1000) &&
        (cancelling || this.resultBytes < 16 * 1024 * 1024),
      'OPERATION_LIMIT',
      'Operation history is full; restart backend.',
    )
    const operation: Operation = {
      id: randomUUID(),
      requestId,
      command,
      status: 'running',
      cancellable: command.startsWith('files.')
        ? false
        : webCommandPolicy(command as WebCommand).cancellable,
    }

    this.requests.set(requestId, { fingerprint, operation })
    this.items.set(operation.id, operation)
    this.publish(operation)
    const task = Promise.resolve()
      .then(execute)
      .catch((): Result<never> => ({
        ok: false,
        error: { code: 'INTERNAL_ERROR', message: 'Operation failed.', details: '' },
      }))
      .then((result) => {
        operation.result = result
        this.resultBytes += Buffer.byteLength(JSON.stringify(result))

        if (operation.cancellable) {
          operation.progress = { ...this.progress() }
        }

        operation.status = result.ok ? 'succeeded' : 'failed'
        this.publish(operation)
      })

    this.tasks.add(task)
    void task.finally(() => this.tasks.delete(task))

    return this.get(operation.id)
  }

  get(id: string): Operation {
    const operation = this.items.get(id)

    invariant(operation, 'NOT_FOUND', 'Operation not found.')

    return operation.cancellable && operation.status === 'running'
      ? { ...operation, progress: { ...this.progress() } }
      : operation
  }

  byRequest(requestId: string): Operation {
    const entry = this.requests.get(requestId)

    invariant(entry, 'NOT_FOUND', 'Request not found.')

    return this.get(entry.operation.id)
  }

  assertNew(requestId: string): void {
    invariant(!this.requests.has(requestId), 'REQUEST_CONFLICT', 'Request ID already used.')
  }

  active(): Operation[] {
    return [...this.items.values()]
      .filter((operation) => operation.status === 'running')
      .map((operation) => this.get(operation.id))
  }

  async drain(): Promise<void> {
    await Promise.all(this.tasks)
  }
}
