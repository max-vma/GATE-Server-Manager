import type { Settings } from '../../shared/schemas'
import type { Application } from '../application'
import type { DesktopActions } from './desktop-actions'

export async function savePreferences(
  core: Application,
  desktop: DesktopActions,
  settings: Settings,
): Promise<Settings> {
  const previous = core.settings.preferences

  desktop.validateSettings(settings, previous)
  const result = await core.settings.saveSettings(settings)

  desktop.applySettings(settings, previous)
  core.logs.setLevel(settings.logLevel)

  return result
}
