import type { Application } from '../../application'

export async function startServer(app: Application, automatic = false): Promise<void> {
  await app.start(automatic)
}


