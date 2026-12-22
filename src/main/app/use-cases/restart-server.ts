import type { Application } from '../../application'

export async function restartServer(app: Application): Promise<void> {
  await app.server.restart()
}


