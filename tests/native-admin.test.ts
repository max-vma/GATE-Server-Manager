import { describe, expect, it, vi } from 'vitest'

import type { AuthStore } from '../src/backend/http/auth-store'
import { nativeAdmin } from '../src/backend/http/native-admin'

describe('private administrator setup lifetime', () => {
  it('drains the in-flight credential write and rejects concurrent or late setup', async () => {
    let release: (() => void) | undefined
    const write = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          release = resolve
        }),
    )
    const store = { configured: false, setupLocal: write } as unknown as AuthStore
    const native = nativeAdmin(store, { host: '127.0.0.1', port: 3210, allowRemote: false })
    const setup = native.setup('private-password-fixture')
    await expect(native.setup('second-password-fixture')).rejects.toMatchObject({ code: 'BUSY' })
    let closed = false
    const close = native.close().then(() => {
      closed = true
    })
    await Promise.resolve()
    expect(closed).toBe(false)
    await expect(native.setup('late-password-fixture')).rejects.toMatchObject({
      code: 'BACKEND_STOPPING',
    })
    release!()
    await Promise.all([setup, close])
    expect(closed).toBe(true)
    expect(write).toHaveBeenCalledOnce()
  })
})
