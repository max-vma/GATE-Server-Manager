import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { LinuxProcessDriver } from '../src/adapters/linux/process-driver'
import { LinuxSecretStorage } from '../src/adapters/linux/secret-storage'
import { createPlatformAdapters } from '../src/backend/platform-adapters'
import { resolveBackendPlatform } from '../src/main/platform'
import { isDriveRoot, normalizePath, pathsOverlap } from '../src/main/utils/paths'

describe('backend platform selection', () => {
  it('selects the separate Windows and Linux runtimes', () => {
    expect(resolveBackendPlatform('win32')).toBe('windows')
    expect(resolveBackendPlatform('linux')).toBe('linux')
  })

  it('rejects unsupported platforms', () => {
    expect(() => resolveBackendPlatform('darwin')).toThrowError(
      expect.objectContaining({ code: 'PLATFORM_UNSUPPORTED' }),
    )
  })

  it('selects the Linux process, secret, and installation adapters as a unit', () => {
    const adapters = createPlatformAdapters('linux', '/app/resources', '/data')

    expect(adapters.processDriver).toBeInstanceOf(LinuxProcessDriver)
    expect(adapters.secrets).toBeInstanceOf(LinuxSecretStorage)
    expect(adapters.steamFactory).toBeTypeOf('function')
  })
})

describe('platform-aware paths', () => {
  it('keeps Linux paths case-sensitive', () => {
    expect(normalizePath('/tmp/GATE', 'linux')).toBe('/tmp/GATE')
    expect(pathsOverlap('/tmp/GATE', '/tmp/gate', 'linux')).toBe(false)
  })

  it('keeps Windows paths case-insensitive', () => {
    const first = path.win32.resolve('C:\\GateData')
    const second = path.win32.resolve('c:\\gatedata')

    expect(normalizePath(first, 'win32')).toBe(normalizePath(second, 'win32'))
    expect(pathsOverlap(first, second, 'win32')).toBe(true)
  })

  it('does not mistake the Linux filesystem root for a Windows drive root', () => {
    expect(isDriveRoot('/', 'linux')).toBe(true)
    expect(isDriveRoot('C:\\', 'win32')).toBe(true)
  })
})
