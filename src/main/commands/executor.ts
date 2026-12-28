import type { Result } from '../../shared/types'
import type { LogService } from '../logging'
import { AppError, invariant } from '../utils/errors'
import type { OperationLock } from '../utils/lock'
import {
  type Command,
  type CommandHandlers,
  type CommandInput,
  commandInputs,
  type CommandOutputs,
  commandPolicy,
} from './contracts'
import { errorResult } from './errors'

interface CommandRuntime {
  lock: OperationLock
  ensureStopped: () => Promise<void>
  logs: Pick<LogService, 'secrets' | 'add'>
}

export class CommandExecutor {
  private closing = false

  constructor(
    private handlers: CommandHandlers,
    private runtime: CommandRuntime,
  ) {}

  async result<K extends Command>(
    command: K,
    payload: unknown,
  ): Promise<Result<CommandOutputs[K]>> {
    try {
      invariant(
        !this.closing || command === 'installation.cancel',
        'BACKEND_STOPPING',
        'Manager is shutting down.',
      )
      const input = commandInputs[command].parse(payload) as CommandInput<K>
      const policy = commandPolicy(command)

      const invoke = async (): Promise<CommandOutputs[K]> => {
        if (policy.stopped) await this.runtime.ensureStopped()

        return await this.handlers[command](input)
      }

      const data = policy.locked ? await this.runtime.lock.run(command, invoke) : await invoke()

      return { ok: true, data }
    } catch (error) {
      return this.failure(command, error, payload)
    }
  }

  async execute<K extends Command>(command: K, input: CommandInput<K>): Promise<CommandOutputs[K]> {
    const result = await this.result(command, input)

    if (!result.ok) {
      throw new AppError(result.error.code, result.error.message, result.error.details)
    }

    return result.data
  }

  failure(command: string, error: unknown, payload?: unknown): Result<never> {
    return errorResult(this.runtime.logs, command, error, payload)
  }

  close(): void {
    this.closing = true
  }

  async fileTask<T>(name: string, action: () => Promise<T>, stopped = true): Promise<Result<T>> {
    try {
      invariant(!this.closing, 'BACKEND_STOPPING', 'Manager is shutting down.')
      const data = await this.runtime.lock.run(name, async () => {
        if (stopped) {
          await this.runtime.ensureStopped()
        }

        return action()
      })

      return { ok: true, data }
    } catch (error) {
      return this.failure(name, error)
    }
  }
}
