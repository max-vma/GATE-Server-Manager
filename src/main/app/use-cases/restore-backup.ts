import type { Application } from '../../application'

export async function restoreBackup(app: Application, backupId: string): Promise<void> {
  await app.backups.restore(backupId)
}


