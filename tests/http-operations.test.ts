import { randomUUID } from 'node:crypto'

import { describe, expect, it, vi } from 'vitest'

import { Operations } from '../src/backend/http/operations'

describe('bounded backend-owned HTTP operation history', () => {
  it('keeps terminal results and deduplication while releasing completed tasks', async () => {
    const publish = vi.fn()
    const operations = new Operations(publish, () => ({ active: false, stage: 'done' }))
    const requestId = randomUUID()
    const execute = vi.fn(async () => ({ ok: true as const, data: undefined }))
    const first = operations.start(requestId, 'installation.update', undefined, execute)
    expect(operations.active()).toHaveLength(1)
    await operations.drain()
    expect(operations.active()).toEqual([])
    expect(operations.byRequest(requestId)).toMatchObject({
      id: first.id,
      status: 'succeeded',
      progress: { active: false, stage: 'done' },
    })
    expect(operations.start(requestId, 'installation.update', undefined, execute).id).toBe(first.id)
    expect(execute).toHaveBeenCalledOnce()
    expect(publish).toHaveBeenCalledTimes(2)
  })

  it('does not evict request IDs when the operation count limit is reached', async () => {
    const operations = new Operations(
      () => {},
      () => ({ active: false, stage: 'done' }),
    )
    const execute = async () => ({ ok: true as const, data: undefined })
    const first = randomUUID()
    operations.start(first, 'web.password.change', { action: 'keep' }, execute)
    for (let index = 1; index < 1000; index++) {
      operations.start(randomUUID(), 'web.password.change', { action: 'keep' }, execute)
    }
    await operations.drain()
    expect(() =>
      operations.start(randomUUID(), 'web.password.change', { action: 'keep' }, execute),
    ).toThrow()
    expect(operations.start(first, 'web.password.change', { action: 'keep' }, execute).status).toBe(
      'succeeded',
    )
  })

  it('sanitizes unexpected executor failures instead of retaining an exception or payload', async () => {
    const operations = new Operations(
      () => {},
      () => ({ active: false, stage: 'done' }),
    )
    const operation = operations.start(
      randomUUID(),
      'web.password.change',
      { action: 'replace', value: 'private-fixture' },
      async () => {
        throw new Error('private-fixture C:/internal')
      },
    )
    await operations.drain()
    const result = operations.get(operation.id)
    expect(result).toMatchObject({
      status: 'failed',
      result: { ok: false, error: { code: 'INTERNAL_ERROR', details: '' } },
    })
    expect(JSON.stringify(result)).not.toContain('private-fixture')
  })
})
