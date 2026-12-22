import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { AppError, invariant } from '../utils/errors'

const MAX_FILES = 100000
const RESERVED_WINDOWS_NAME = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i
const INVALID_SEGMENT_CHARS = /[<>"|?*]/
const TRAILING_DOT_OR_SPACE = /[. ]$/

function isControlChar(char: string): boolean {
  return char.charCodeAt(0) < 32
}

function isSafeSegment(segment: string): boolean {
  return (
    Boolean(segment) &&
    segment !== '.' &&
    segment !== '..' &&
    !TRAILING_DOT_OR_SPACE.test(segment) &&
    !RESERVED_WINDOWS_NAME.test(segment) &&
    !INVALID_SEGMENT_CHARS.test(segment) &&
    !Array.from(segment).some(isControlChar)
  )
}

export async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file)

    return true
  } catch {
    return false
  }
}

export function inside(root: string, relative: string): string {
  invariant(
    Boolean(relative) &&
      !relative.includes('\\') &&
      !relative.includes(':') &&
      !relative.startsWith('/'),
    'UNSAFE_PATH',
    'Недопустимый путь.',
  )
  const parts = relative.split('/')

  invariant(parts.every(isSafeSegment), 'UNSAFE_PATH', 'Недопустимый путь в архиве.')
  const base = path.resolve(root)
  const result = path.resolve(base, ...parts)

  invariant(
    result.startsWith(base + path.sep),
    'UNSAFE_PATH',
    'Путь выходит за пределы директории.',
  )

  return result
}

export async function rejectLinks(root: string): Promise<void> {
  const absolute = path.resolve(root)
  const parsed = path.parse(absolute)
  let cursor = parsed.root

  for (const part of absolute.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
    cursor = path.join(cursor, part)

    try {
      invariant(
        !(await fs.lstat(cursor)).isSymbolicLink(),
        'LINK_PATH',
        'Символические ссылки и junction не поддерживаются.',
      )
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    }
  }
}

export async function atomicWrite(file: string, text: string | Buffer): Promise<void> {
  await rejectLinks(file)
  await fs.mkdir(path.dirname(file), { recursive: true })
  const temp = `${file}.${randomUUID()}.tmp`

  try {
    const handle = await fs.open(temp, 'wx')

    try {
      await handle.writeFile(text)
      await handle.sync()
    } finally {
      await handle.close()
    }

    await fs.rename(temp, file)
  } finally {
    await fs.rm(temp, { force: true })
  }
}

export async function walk(
  root: string,
): Promise<Array<{ absolute: string; relative: string; size: number; mtime: number }>> {
  await rejectLinks(root)
  const files: Array<{ absolute: string; relative: string; size: number; mtime: number }> = []

  async function visit(dir: string): Promise<void> {
    for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name)

      invariant(!entry.isSymbolicLink(), 'LINK_PATH', 'Обнаружена ссылка в сохраняемых данных.')

      if (entry.isDirectory()) await visit(file)
      else if (entry.isFile()) {
        const stat = await fs.stat(file)

        files.push({
          absolute: file,
          relative: path.relative(root, file).split(path.sep).join('/'),
          size: stat.size,
          mtime: stat.mtimeMs,
        })
      }

      invariant(files.length <= MAX_FILES, 'TOO_MANY_FILES', 'Слишком много файлов в директории.')
    }
  }

  if (await exists(root)) await visit(root)

  return files
}

export async function diskFree(directory: string): Promise<number> {
  const stats = await fs.statfs(directory)

  return stats.bavail * stats.bsize
}

export async function writable(directory: string): Promise<void> {
  await rejectLinks(directory)
  const file = path.join(directory, `.gate-write-${randomUUID()}`)

  try {
    await fs.writeFile(file, '', { flag: 'wx' })
    await fs.unlink(file)
  } catch {
    throw new AppError(
      'NOT_WRITABLE',
      'Нет прав записи в выбранную папку. Выберите другую директорию.',
    )
  }
}
