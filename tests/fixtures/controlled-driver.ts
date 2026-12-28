import { type ChildProcess, spawn } from 'node:child_process'

import { executable } from '../../src/main/abiotic'
import type { ProcessDriver, ProcessIdentity } from '../../src/main/process-driver'

// Runs only an idle Node child; the synthetic game executable is never executed.
export class ControlledDriver implements ProcessDriver {
  child?: ChildProcess

  identity?: ProcessIdentity

  ended = false

  async launch(root: string): Promise<number> {
    const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      stdio: 'ignore',
      shell: false,
      windowsHide: true,
    })
    this.child = child
    this.ended = false
    child.on('exit', () => {
      this.ended = true
    })
    await new Promise<void>((resolve, reject) => {
      child.once('spawn', resolve)
      child.once('error', reject)
    })
    this.identity = {
      pid: child.pid!,
      executable: executable(root),
      created: new Date().toISOString(),
      cpuSeconds: 0,
      memory: 12345,
    }
    return child.pid!
  }

  async inspect(): Promise<ProcessIdentity[]> {
    return this.identity && !this.ended ? [this.identity] : []
  }

  async terminate(identity: ProcessIdentity): Promise<void> {
    if (this.identity?.pid !== identity.pid || this.identity.created !== identity.created) {
      throw new Error('identity changed')
    }
    await this.crash()
  }

  async crash(): Promise<void> {
    const child = this.child
    if (!child || this.ended) {
      return
    }
    const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()))
    child.kill()
    await exited
  }
}
