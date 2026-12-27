import { z } from 'zod'

import type { Result } from '../../shared/types'
import type { LogService } from '../logging'
import { AppError, errorMessage, redact } from '../utils/errors'

export function commandError(error: unknown, secrets: string[]): AppError {
  let code = 'OPERATION_FAILED'
  let message = 'Не удалось выполнить операцию. Проверьте права доступа, свободное место и журнал.'

  if (error instanceof AppError) {
    code = error.code
    message = error.message
  } else if (error instanceof z.ZodError) {
    code = 'VALIDATION'
    message = 'Проверьте введённые значения.'
  }

  return new AppError(code, redact(message, secrets), redact(errorMessage(error), secrets))
}

export function errorResult(
  logs: Pick<LogService, 'secrets' | 'add'>,
  command: string,
  error: unknown,
  payload?: unknown,
): Result<never> {
  const secrets = [...logs.secrets]

  if (
    command === 'web.password.change' &&
    typeof payload === 'object' &&
    payload !== null &&
    'value' in payload &&
    typeof payload.value === 'string'
  ) {
    secrets.push(payload.value)
  }

  if (
    command === 'configuration.save' &&
    typeof payload === 'object' &&
    payload !== null &&
    'password' in payload &&
    typeof payload.password === 'string'
  ) {
    secrets.push(payload.password)
  }

  const normalized = commandError(error, secrets)

  logs.add(`${command}: ${normalized.code}: ${normalized.detail}`, 'app', 'ERROR')

  return {
    ok: false,
    error: { code: normalized.code, message: normalized.message, details: normalized.detail },
  }
}
