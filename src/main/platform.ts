import { invariant } from './utils/errors'

export type BackendPlatform = 'linux' | 'windows'

export function resolveBackendPlatform(platform: NodeJS.Platform): BackendPlatform {
  if (platform === 'win32') return 'windows'
  if (platform === 'linux') return 'linux'

  invariant(false, 'PLATFORM_UNSUPPORTED', 'This backend supports Windows and Linux only.')
}
