import type { Application } from '../../application'
import { AppError } from '../../utils/errors'

export async function stopServer(app: Application): Promise<void> {
  try {
    await app.server.stop()
  } catch (error) {
    if (error instanceof AppError && error.code === 'GRACEFUL_UNCONFIRMED') {
      throw error
    }

    throw error
  }
}


