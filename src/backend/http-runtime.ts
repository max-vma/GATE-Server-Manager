import type { ApplicationRuntime } from '../main/runtime'
import type { HttpConfiguration } from './configuration'
import type { EventStream } from './http/events'
import { createHttpServer } from './http/server'

export interface BackendRuntime extends ApplicationRuntime {
  origin: string
  instance: string
  adminConfigured: () => boolean
  setupAdmin: (password: string) => Promise<void>
}

export async function attachHttp(
  runtime: ApplicationRuntime,
  config: HttpConfiguration,
  events: EventStream,
  webDirectory: string,
): Promise<BackendRuntime> {
  try {
    const http = await createHttpServer(runtime.application, config, events, webDirectory)

    try {
      await http.server.listen({ host: config.host, port: config.port })
    } catch (error) {
      await http.close()
      throw error
    }

    let shutdown: Promise<void> | undefined

    return {
      origin: http.origin,
      instance: http.instance,
      adminConfigured: http.adminConfigured,
      setupAdmin: http.setupAdmin,
      application: runtime.application,
      shutdown: () => {
        shutdown ??= Promise.allSettled([http.close(), runtime.application.shutdown()]).then(
          async (results) => {
            await runtime.shutdown()

            if (results.some((result) => result.status === 'rejected')) {
              throw new Error('Backend cleanup failed.')
            }
          },
        )

        return shutdown
      },
    }
  } catch (error) {
    await runtime.shutdown()
    throw error
  }
}
