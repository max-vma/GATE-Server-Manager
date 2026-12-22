import { AppError } from './errors'

export class OperationLock {
  private operation: string | null = null

  get busy(): boolean {
    return this.operation !== null
  }

  async run<T>(name: string, fn: () => Promise<T>): Promise<T> {
    if (this.operation) throw new AppError('BUSY', `Операция «${this.operation}» ещё выполняется.`)
    this.operation = name

    try {
      return await fn()
    } finally {
      this.operation = null
    }
  }
}
