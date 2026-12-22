import type { Application } from '../../application'

export async function installServer(app: Application): Promise<void> {
  await app.install('install')
}


