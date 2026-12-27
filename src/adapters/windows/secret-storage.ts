import type { SecretStorage } from '../../main/settings'
import { runDpapi } from './dpapi-process'

export class WindowsSecretStorage implements SecretStorage {
  readonly id = 'windows-dpapi-current-user-v1'

  private availability?: Promise<boolean>

  constructor(private script: string) {}

  isAvailable(): Promise<boolean> {
    this.availability ??= runDpapi(this.script, 'protect', Buffer.from('GATE availability probe'))
      .then((value) => value.length > 0)
      .catch(() => false)

    return this.availability
  }

  encrypt(value: string): Promise<Buffer> {
    return runDpapi(this.script, 'protect', Buffer.from(value, 'utf8'))
  }

  async decrypt(value: Buffer): Promise<string> {
    return (await runDpapi(this.script, 'unprotect', value)).toString('utf8')
  }
}
