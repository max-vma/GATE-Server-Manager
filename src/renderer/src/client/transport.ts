import type { Result } from '../../../shared/types'
import {
  type WebCommand,
  webCommandPolicy,
  type WebInput,
  type WebOutputs,
} from '../../../shared/web-contracts'
import { createRequestId } from './request-id'
import { useConnection } from './state'

export interface Session {
  csrf: string
  instance: string
}

export class HttpFailure extends Error {
  constructor(public result: Result<never>) {
    super('HTTP request rejected.')
  }
}

export interface ClientOperation {
  id: string
  status: 'running' | 'succeeded' | 'failed'
  result?: Result<unknown>
}

export function failure(code: string, message: string): Result<never> {
  return { ok: false, error: { code, message, details: '' } }
}

export class HttpClient {
  session?: Session

  configurationRevision?: string

  settingsRevision?: string

  async request<T>(url: string, options?: RequestInit): Promise<T> {
    try {
      const response = await fetch(url, {
        ...options,
        credentials: 'same-origin',
        headers: { ...this.headers(), ...options?.headers },
        signal: AbortSignal.timeout(130_000),
      })

      if (response.status === 401) {
        useConnection.setState({ status: 'expired', authenticated: false })
      }

      if (!response.ok) {
        const result = (await response.json()) as Result<never>

        throw new HttpFailure(result)
      }

      return (await response.json()) as T
    } catch (error) {
      if (!(error instanceof HttpFailure) && useConnection.getState().status !== 'expired') {
        useConnection.setState({ status: 'disconnected' })
      }

      throw error
    }
  }

  headers(): Record<string, string> {
    return this.session
      ? { 'X-CSRF-Token': this.session.csrf, 'X-GATE-Instance': this.session.instance }
      : {}
  }

  async authenticate(): Promise<void> {
    const status = await this.request<{ configured: boolean }>('/api/auth')

    useConnection.setState({ configured: status.configured })

    try {
      this.session = await this.request<Session>('/api/auth/session')
      useConnection.setState({ authenticated: true, status: 'connected' })
    } catch {
      useConnection.setState({ authenticated: false })
    }
  }

  async login(password: string, remember = false): Promise<void> {
    const setup = !useConnection.getState().configured

    this.session = await this.request<Session>(`/api/auth/${setup ? 'setup' : 'login'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password, remember }),
    })
    useConnection.setState({
      authenticated: true,
      configured: true,
      status: 'connected',
    })
  }

  async command<K extends WebCommand>(
    command: K,
    input: WebInput<K>,
  ): Promise<Result<WebOutputs[K]>> {
    try {
      if (!webCommandPolicy(command).mutates) {
        return await this.request<Result<WebOutputs[K]>>(`/api/read/${command}`)
      }

      return await this.mutate(`/api/commands/${command}`, { input })
    } catch (error) {
      if (error instanceof HttpFailure) {
        return error.result
      }

      return failure(
        'CONNECTION',
        'Нет соединения или истекла сессия. Команда не повторяется автоматически.',
      )
    }
  }

  async mutate<T>(url: string, payload: object): Promise<Result<T>> {
    const requestId = createRequestId()
    let operation: ClientOperation

    try {
      const response = await this.request<{ operation: ClientOperation }>(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, requestId }),
      })

      operation = response.operation
    } catch (error) {
      if (error instanceof HttpFailure) {
        return error.result
      }

      // Reconcile by GET only. Never resubmit a mutation, including after a backend restart.
      try {
        operation = (
          await this.request<{ operation: ClientOperation }>(`/api/requests/${requestId}`)
        ).operation
      } catch {
        return failure(
          'REQUEST_UNCERTAIN',
          `Проверьте состояние сервера перед повтором. ID запроса: ${requestId}`,
        )
      }
    }

    return this.wait<T>(operation)
  }

  async wait<T>(operation: ClientOperation): Promise<Result<T>> {
    let current = operation

    while (current.status === 'running') {
      await new Promise<void>((resolve) => setTimeout(resolve, 500))
      current = (
        await this.request<{ operation: ClientOperation }>(`/api/operations/${current.id}`)
      ).operation
    }

    return (
      (current.result as Result<T> | undefined) ??
      failure('PROTOCOL', 'Некорректный ответ backend.')
    )
  }
}

export const http = new HttpClient()
