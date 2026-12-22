import type { Application } from '../../application'

export async function validateServer(app: Application): Promise<void> {
  await app.install('validate')
}


