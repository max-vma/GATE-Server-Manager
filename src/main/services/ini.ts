import fs from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { atomicWrite, exists, rejectLinks } from './filesystem'
import { AppError } from '../utils/errors'

export function revision(source: string): string { return createHash('sha256').update(source).digest('hex') }
export function readSection(source: string, section: string): Record<string, string> {
  const values: Record<string, string> = Object.create(null) as Record<string, string>
  let current = ''
  for (const line of source.split(/\r?\n/)) {
    const head = line.match(/^\s*\[([^\]]+)\]/)
    if (head) current = head[1]
    else if (current === section) { const pair = line.match(/^\s*([^;#=\s]+)\s*=\s*(.*?)(?:\s+[;#].*)?$/); if (pair) values[pair[1]] = pair[2] }
  }
  return values
}
export function patchIni(source: string, section: string, values: Record<string, string | number | boolean>): string {
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const lines = source ? source.split(/\r?\n/) : []
  const seen = new Set<string>()
  let current = '', sectionEnd = -1
  for (let i = 0; i < lines.length; i++) {
    const head = lines[i].match(/^\s*\[([^\]]+)\]/)
    if (head) { if (current === section && sectionEnd < 0) sectionEnd = i; current = head[1]; continue }
    if (current !== section) continue
    const pair = lines[i].match(/^(\s*([^;#=\s]+)\s*=\s*)(.*?)(\s+[;#].*)?$/)
    if (pair && Object.hasOwn(values, pair[2])) {
      if (seen.has(pair[2])) throw new AppError('DUPLICATE_INI_KEY', `Ключ ${pair[2]} повторяется. Устраните неоднозначность в исходном INI.`)
      seen.add(pair[2]); lines[i] = pair[1] + iniValue(values[pair[2]]) + (pair[4] ?? '')
    }
  }
  const missing = Object.entries(values).filter(([key]) => !seen.has(key)).map(([key, value]) => `${key}=${iniValue(value)}`)
  if (current === section && sectionEnd < 0) sectionEnd = lines.length
  if (sectionEnd < 0) lines.push(...(lines.length ? [''] : []), `[${section}]`, ...missing)
  else lines.splice(sectionEnd, 0, ...missing)
  return lines.join(eol)
}
function iniValue(value: string | number | boolean): string { return typeof value === 'boolean' ? (value ? 'True' : 'False') : String(value) }
export async function readIni(file: string): Promise<{ source: string; revision: string; exists: boolean }> {
  await rejectLinks(file)
  const present = await exists(file)
  if (present && (await fs.stat(file)).size > 2 * 1024 * 1024) throw new AppError('INI_TOO_LARGE', 'INI превышает 2 МБ.')
  const source = present ? await fs.readFile(file, 'utf8') : ''
  return { source, revision: revision(source), exists: present }
}
export async function saveIni(file: string, expected: string, source: string): Promise<void> {
  const current = await readIni(file)
  if (current.revision !== expected) throw new AppError('EXTERNAL_CHANGE', 'Файл изменён вне приложения. Перезагрузите его перед сохранением.')
  if (current.exists) await fs.copyFile(file, `${file}.gate-${Date.now()}.bak`)
  await atomicWrite(file, source)
}
