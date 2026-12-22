import path from 'node:path'

export function normalizePath(target: string): string {
  return path.resolve(target).toLowerCase()
}

export function pathsOverlap(first: string, second: string): boolean {
  const left = normalizePath(first)
  const right = normalizePath(second)

  return left === right || left.startsWith(right + path.sep) || right.startsWith(left + path.sep)
}

export function isDriveRoot(target: string): boolean {
  const normalized = normalizePath(target)

  return normalized === path.parse(normalized).root
}
