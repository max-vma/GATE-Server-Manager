import type { BackupInfo } from '../../../shared/types'
import type { Application } from '../../application'

export async function createBackup(
  app: Application,
  reason: BackupInfo['reason'] = 'manual',
): Promise<BackupInfo> {
  return app.backups.create(reason)
}
