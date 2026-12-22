import type { Application } from '../../application'

export async function deleteWorld(app: Application, worldId: string): Promise<void> {
  await app.worlds.delete(worldId)
}


