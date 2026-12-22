export class AppError extends Error {
  constructor(
    public code: string,
    message: string,
    public detail = '',
  ) {
    super(message)
  }
}

export function invariant(value: unknown, code: string, message: string): asserts value {
  if (!value) throw new AppError(code, message)
}

export function errorMessage(error: unknown, fallback = 'Неизвестная ошибка'): string {
  if (error instanceof Error) return error.message

  return typeof error === 'string' && error ? error : fallback
}

export function redact(text: string, secrets: string[] = []): string {
  let safe = text.replace(
    /(-(ServerPassword|AdminPassword|ModioToken)=)("[^"]*"|\S+)/gi,
    '$1[REDACTED]',
  )

  for (const secret of secrets) if (secret) safe = safe.split(secret).join('[REDACTED]')

  return safe
}
