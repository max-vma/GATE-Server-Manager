import type { Application } from '../../application'

export async function forceStopServer(app: Application): Promise<void> {
  await app.server.forceStop()
}


