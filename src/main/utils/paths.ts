import path from 'node:path'

export function normalizePath(
  target: string,
  platform: NodeJS.Platform = process.platform,
): string {
  let resolved: string

  if (platform === 'win32') resolved = path.win32.resolve(target)
  else if (platform === 'linux') resolved = path.posix.resolve(target)
  else resolved = path.resolve(target)

  return platform === 'win32' ? resolved.toLowerCase() : resolved
}

export function pathsOverlap(
  first: string,
  second: string,
  platform: NodeJS.Platform = process.platform,
): boolean {
  const left = normalizePath(first, platform)
  const right = normalizePath(second, platform)
  const separator = platform === 'win32' ? path.win32.sep : path.posix.sep

  return left === right || left.startsWith(right + separator) || right.startsWith(left + separator)
}

export function isDriveRoot(target: string, platform: NodeJS.Platform = process.platform): boolean {
  const normalized = normalizePath(target, platform)
  const platformPath = platform === 'win32' ? path.win32 : path.posix

  return normalized === platformPath.parse(normalized).root
}
