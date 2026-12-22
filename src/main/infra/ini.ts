import { createHash } from 'node:crypto'
import fs from 'node:fs/promises'

import { AppError } from '../utils/errors'
import { atomicWrite, exists, rejectLinks } from './filesystem'

const MAX_INI_BYTES = 2 * 1024 ** 2
const SECTION_PATTERN = /^\s*\[([^\]]+)\]/
const PAIR_PATTERN = /^\s*([^;#=\s]+)\s*=\s*(.*?)(?:\s+[;#].*)?$/
const PATCH_PAIR_PATTERN = /^(\s*([^;#=\s]+)\s*=\s*)(.*?)(\s+[;#].*)?$/

function sectionName(line: string): string | undefined {
  return line.match(SECTION_PATTERN)?.[1]
}

export function revision(source: string): string {
  return createHash('sha256').update(source).digest('hex')
}

export function readSection(source: string, section: string): Record<string, string> {
  const values: Record<string, string> = Object.create(null) as Record<string, string>
  let current = ''

  for (const line of source.split(/\r?\n/)) {
    const head = sectionName(line)

    if (head) {
      current = head
      continue
    }

    if (current !== section) continue
    const pair = line.match(PAIR_PATTERN)

    if (pair) values[pair[1]] = pair[2]
  }

  return values
}

function findSectionEnd(lines: string[], section: string): number {
  let current = ''
  let end = -1

  for (let index = 0; index < lines.length; index += 1) {
    const head = sectionName(lines[index])

    if (!head) continue
    if (current === section && end < 0) end = index
    current = head
  }

  if (current === section && end < 0) return lines.length

  return end
}

function applySectionValues(
  lines: string[],
  section: string,
  values: Record<string, string | number | boolean>,
  seen: Set<string>,
): void {
  let current = ''

  for (let index = 0; index < lines.length; index += 1) {
    const head = sectionName(lines[index])

    if (head) {
      current = head
      continue
    }

    if (current !== section) continue
    const pair = lines[index].match(PATCH_PAIR_PATTERN)

    if (!pair || !Object.hasOwn(values, pair[2])) continue

    if (seen.has(pair[2])) {
      throw new AppError(
        'DUPLICATE_INI_KEY',
        `Key ${pair[2]} is duplicated. Resolve ambiguity in source INI.`,
      )
    }

    seen.add(pair[2])
    const comment = pair[4] as string | undefined

    lines[index] = pair[1] + iniValue(values[pair[2]]) + (comment ?? '')
  }
}

export function patchIni(
  source: string,
  section: string,
  values: Record<string, string | number | boolean>,
): string {
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const lines = source ? source.split(/\r?\n/) : []
  const seen = new Set<string>()
  const sectionEnd = findSectionEnd(lines, section)

  applySectionValues(lines, section, values, seen)
  const missing = Object.entries(values)
    .filter(([key]) => !seen.has(key))
    .map(([key, value]) => `${key}=${iniValue(value)}`)

  if (sectionEnd < 0) lines.push(...(lines.length ? [''] : []), `[${section}]`, ...missing)
  else lines.splice(sectionEnd, 0, ...missing)

  return lines.join(eol)
}

function iniValue(value: string | number | boolean): string {
  if (typeof value === 'boolean') return value ? 'True' : 'False'

  return String(value)
}

export interface IniDocument {
  source: string
  revision: string
  exists: boolean
}

export async function readIni(file: string): Promise<IniDocument> {
  await rejectLinks(file)
  const present = await exists(file)

  if (present && (await fs.stat(file)).size > MAX_INI_BYTES) {
    throw new AppError('INI_TOO_LARGE', 'INI exceeds 2 MB.')
  }

  const source = present ? await fs.readFile(file, 'utf8') : ''

  return { source, revision: revision(source), exists: present }
}

export async function saveIni(file: string, expected: string, source: string): Promise<void> {
  const current = await readIni(file)

  if (current.revision !== expected)
    throw new AppError(
      'EXTERNAL_CHANGE',
      'File modified outside application. Reload before saving.',
    )
  if (current.exists) await fs.copyFile(file, `${file}.gate-${Date.now()}.bak`)
  await atomicWrite(file, source)
}
