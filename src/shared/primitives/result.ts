export type Result<T> =
  { ok: true; data: T } | { ok: false; error: { code: string; message: string; details: string } }

export function ok<T>(data: T): Result<T> {
  return { ok: true, data }
}

export function err(code: string, message: string, details = ''): Result<never> {
  return { ok: false, error: { code, message, details } }
}

export function isOk<T>(result: Result<T>): result is { ok: true; data: T } {
  return result.ok
}

export function isErr<T>(
  result: Result<T>,
): result is { ok: false; error: { code: string; message: string; details: string } } {
  return !result.ok
}
