import { invariant } from '../../main/utils/errors'
import type { HttpConfiguration } from '../configuration'
import type { AuthStore } from './auth-store'

// This capability is returned only to the process supervisor, never registered as an HTTP route.
export function nativeAdmin(store: AuthStore, config: HttpConfiguration) {
  let pending: Promise<void> | undefined
  let closing = false

  return {
    configured: () => store.configured,
    setup: async (password: string): Promise<void> => {
      invariant(
        config.host === '127.0.0.1' && !config.allowRemote && !config.publicOrigin,
        'FORBIDDEN',
        'Native setup requires a local backend.',
      )
      invariant(!closing, 'BACKEND_STOPPING', 'Manager is shutting down.')
      invariant(!pending, 'BUSY', 'Administrator setup is in progress.')
      pending = store.setupLocal(password)

      try {
        await pending
      } finally {
        pending = undefined
      }
    },
    close: async (): Promise<void> => {
      closing = true
      await pending?.catch(() => {})
    },
  }
}
