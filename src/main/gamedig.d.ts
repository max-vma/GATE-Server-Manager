declare module 'gamedig' {
  export class GameDig {
    static query(options: {
      type: string
      host: string
      port: number
      socketTimeout?: number
      attemptTimeout?: number
      maxAttempts?: number
      requestRules?: boolean
      givenPortOnly?: boolean
    }): Promise<unknown>
  }
}
