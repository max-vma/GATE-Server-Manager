import path from 'node:path'

import { sandboxOptions, validateSandbox } from '../../shared/sandbox'
import type { SandboxSave } from '../../shared/schemas'
import type { AdminDocument, SandboxDocument } from '../../shared/types'
import { abiotic } from '../games/abiotic-factor/adapter'
import { invariant } from '../utils/errors'
import { patchIni, readIni, readSection, saveIni } from './ini'

export class ConfigurationService {
  constructor(
    private root: () => string,
    private world: () => string,
    private requireStopped: () => void,
  ) {}

  private get sandboxFile(): string {
    return path.join(abiotic.worlds(this.root()), this.world(), 'SandboxSettings.ini')
  }

  private get adminFile(): string {
    return path.join(abiotic.saved(this.root()), 'SaveGames', 'Server', 'Admin.ini')
  }

  async getSandbox(): Promise<SandboxDocument> {
    const doc = await readIni(this.sandboxFile)

    return { ...doc, values: readSection(doc.source, 'SandboxSettings') }
  }

  async saveSandbox(input: SandboxSave): Promise<SandboxDocument> {
    this.requireStopped()
    const values = validateSandbox(input.values)
    const doc = await this.getSandbox()

    await saveIni(this.sandboxFile, input.revision, patchIni(doc.source, 'SandboxSettings', values))

    return this.getSandbox()
  }

  async importSandbox(source: string): Promise<SandboxDocument> {
    this.requireStopped()
    invariant(
      source.length <= 2 * 1024 * 1024 && /^\s*\[SandboxSettings\]/m.test(source),
      'INVALID_INI',
      'Не найдена секция [SandboxSettings].',
    )
    const current = await this.getSandbox()
    // Import only supported values; current unknown sections and comments remain untouched.
    const parsed = readSection(source, 'SandboxSettings')
    const values: Record<string, number | boolean> = {}

    for (const option of sandboxOptions)
      if (Object.hasOwn(parsed, option.key)) {
        if (option.type === 'boolean') {
          invariant(
            /^(true|false)$/i.test(parsed[option.key]),
            'INVALID_INI',
            `Неверное значение ${option.key}`,
          )
          values[option.key] = parsed[option.key].toLowerCase() === 'true'
        } else values[option.key] = Number(parsed[option.key])
      }

    return this.saveSandbox({ revision: current.revision, values })
  }

  async getAdmins(): Promise<AdminDocument> {
    const doc = await readIni(this.adminFile)
    let section = ''
    const moderators: string[] = []

    for (const line of doc.source.split(/\r?\n/)) {
      const head = line.match(/^\s*\[([^\]]+)\]/)

      if (head) section = head[1]
      else if (section === 'Moderators') {
        const m = line.match(/^\s*Moderator\s*=\s*(\d{17})\s*$/)

        if (m) moderators.push(m[1])
      }
    }

    return { ...doc, moderators }
  }

  async saveAdmins(expected: string, moderators: string[]): Promise<AdminDocument> {
    this.requireStopped()
    const current = await this.getAdmins()
    const eol = current.source.includes('\r\n') ? '\r\n' : '\n'
    let section = ''
    let found = false
    const output: string[] = []

    for (const line of current.source.split(/\r?\n/)) {
      const head = line.match(/^\s*\[([^\]]+)\]/)

      if (head) {
        section = head[1]
        output.push(line)

        if (section === 'Moderators' && !found) {
          found = true
          output.push(...[...new Set(moderators)].map((id) => `Moderator=${id}`))
        }
      } else if (!(section === 'Moderators' && /^\s*Moderator\s*=/.test(line))) output.push(line)
    }

    if (!found)
      output.push('[Moderators]', ...[...new Set(moderators)].map((id) => `Moderator=${id}`))
    await saveIni(this.adminFile, expected, output.join(eol))

    return this.getAdmins()
  }
}
