import type { DirectorySelection } from '../../../shared/types'
import type { Application } from '../../application'

export async function selectDirectory(
  app: Application,
  existing: boolean,
): Promise<DirectorySelection | null> {
  return app.selectDirectory(existing)
}
