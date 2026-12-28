import { Application } from './application'
import type { ApplicationDependencies } from './application-dependencies'
import { acquireDataDirectory, type DataDirectoryLease } from './data-directory-lock'

export interface ApplicationRuntime {
  application: Application
  shutdown(): Promise<void>
}

export async function startApplication(
  dependencies: ApplicationDependencies,
): Promise<ApplicationRuntime> {
  let lease: DataDirectoryLease

  try {
    lease = await acquireDataDirectory(dependencies.dataDirectory)
  } catch (error) {
    await dependencies.logger.close()
    throw error
  }

  const application = new Application(dependencies)

  try {
    await application.initialize()
  } catch (error) {
    try {
      await application.shutdown()
    } finally {
      await lease.release()
    }

    throw error
  }

  let shutdown: Promise<void> | undefined

  return {
    application,
    shutdown: () => {
      shutdown ??= application.shutdown().finally(() => lease.release())

      return shutdown
    },
  }
}
