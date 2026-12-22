import type { Application } from '../../application'

export async function updateServer(app: Application): Promise<void> {
  await app.install('update')
}


