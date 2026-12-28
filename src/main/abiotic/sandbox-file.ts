import type { SandboxSave } from '../../shared/configuration'
import { sandboxOptions, validateSandbox } from '../../shared/configuration'
import type { SandboxDocument } from '../../shared/types'
import { patchIni, readIni, readSection, saveIni } from '../infra/ini'
import { invariant } from '../utils/errors'
import { sandboxFile } from './paths'

export class SandboxFileService {
  constructor(
    private root: () => string,
    private world: () => string,
    private requireStopped: () => void,
  ) {}

  private get file(): string {
    return sandboxFile(this.root(), this.world())
  }

  async get(): Promise<SandboxDocument> {
    const doc = await readIni(this.file)

    return { ...doc, values: readSection(doc.source, 'SandboxSettings'), world: this.world() }
  }

  async save(input: SandboxSave): Promise<SandboxDocument> {
    this.requireStopped()
    invariant(
      !input.world || input.world === this.world(),
      'EXTERNAL_CHANGE',
      'The active world changed. Reload before saving.',
    )
    const values = validateSandbox(input.values)
    const doc = await this.get()

    await saveIni(this.file, input.revision, patchIni(doc.source, 'SandboxSettings', values))

    return this.get()
  }

  async import(source: string): Promise<SandboxDocument> {
    this.requireStopped()
    invariant(
      source.length <= 2 * 1024 * 1024 && /^\s*\[SandboxSettings\]/m.test(source),
      'INVALID_INI',
      'Section [SandboxSettings] not found.',
    )
    const current = await this.get()
    const parsed = readSection(source, 'SandboxSettings')
    const values: Record<string, number | boolean> = {}

    for (const option of sandboxOptions)
      if (Object.hasOwn(parsed, option.key)) {
        if (option.type === 'boolean') {
          invariant(
            /^(true|false)$/i.test(parsed[option.key]),
            'INVALID_INI',
            `Invalid value for ${option.key}`,
          )
          values[option.key] = parsed[option.key].toLowerCase() === 'true'
        } else values[option.key] = Number(parsed[option.key])
      }

    return this.save({ revision: current.revision, values })
  }
}
