import { AppError } from './errors'

export class OperationLock {
  private operation: string | null = null

  private idle = Promise.resolve()

  get busy(): boolean {
    return this.operation !== null
  }

  async run<T>(name: string, fn: () => Promise<T>): Promise<T> {
    if (this.operation) throw new AppError('BUSY', `Операция «${this.operation}» ещё выполняется.`)
    this.operation = name

    let release = (): void => {}

    this.idle = new Promise<void>((resolve) => {
      release = resolve
    })

    try {
      return await fn()
    } finally {
      this.operation = null
      release()
    }
  }

  waitForIdle(): Promise<void> {
    return this.idle
  }
}
