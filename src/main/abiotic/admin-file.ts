import type { AdminDocument } from '../../shared/types'
import { readIni, saveIni } from '../infra/ini'
import { adminFile } from './paths'

export class AdminFileService {
  constructor(
    private root: () => string,
    private requireStopped: () => void,
  ) {}

  private get file(): string {
    return adminFile(this.root())
  }

  async get(): Promise<AdminDocument> {
    const doc = await readIni(this.file)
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

  async save(expected: string, moderators: string[]): Promise<AdminDocument> {
    this.requireStopped()
    const current = await this.get()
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
    await saveIni(this.file, expected, output.join(eol))

    return this.get()
  }
}
