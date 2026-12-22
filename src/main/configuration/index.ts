import type { SandboxSave } from '../../shared/configuration'
import type { AdminDocument, SandboxDocument } from '../../shared/types'
import { AdminFileService } from '../abiotic/admin-file'
import { SandboxFileService } from '../abiotic/sandbox-file'

export class ConfigurationService {
  private sandbox: SandboxFileService

  private admins: AdminFileService

  constructor(
    root: () => string,
    world: () => string,
    requireStopped: () => void,
  ) {
    this.sandbox = new SandboxFileService(root, world, requireStopped)
    this.admins = new AdminFileService(root, requireStopped)
  }

  async getSandbox(): Promise<SandboxDocument> {
    return this.sandbox.get()
  }

  async saveSandbox(input: SandboxSave): Promise<SandboxDocument> {
    return this.sandbox.save(input)
  }

  async importSandbox(source: string): Promise<SandboxDocument> {
    return this.sandbox.import(source)
  }

  async getAdmins(): Promise<AdminDocument> {
    return this.admins.get()
  }

  async saveAdmins(expected: string, moderators: string[]): Promise<AdminDocument> {
    return this.admins.save(expected, moderators)
  }
}