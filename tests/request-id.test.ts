// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createRequestId } from '../src/renderer/src/client/request-id'

afterEach(() => vi.unstubAllGlobals())

describe('browser request IDs', () => {
  it('uses the native UUID generator when available', () => {
    const randomUUID = vi.fn(() => '12345678-1234-4234-8234-123456789abc')
    vi.stubGlobal('crypto', { randomUUID })

    expect(createRequestId()).toBe('12345678-1234-4234-8234-123456789abc')
    expect(randomUUID).toHaveBeenCalledOnce()
  })

  it('sets UUID v4 version and variant bits without randomUUID', () => {
    const getRandomValues = vi.fn((bytes: Uint8Array) => bytes.fill(255))
    vi.stubGlobal('crypto', { getRandomValues })

    expect(createRequestId()).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
    expect(getRandomValues).toHaveBeenCalledOnce()
    expect(getRandomValues.mock.calls[0]?.[0]).toHaveLength(16)
  })

  it('pads zero bytes and preserves the UUID layout', () => {
    vi.stubGlobal('crypto', { getRandomValues: (bytes: Uint8Array) => bytes.fill(0) })

    expect(createRequestId()).toBe('00000000-0000-4000-8000-000000000000')
  })
})
