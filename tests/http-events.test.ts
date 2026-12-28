import { EventEmitter } from 'node:events'
import type { ServerResponse } from 'node:http'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { EventStream } from '../src/backend/http/events'
import { Sessions } from '../src/backend/http/sessions'

function responseFixture() {
  const emitter = new EventEmitter()
  const chunks: string[] = []
  const write = vi.fn((text: string) => {
    chunks.push(text)
    return true
  })
  const end = vi.fn((text?: string) => {
    if (text) {
      chunks.push(text)
    }
    emitter.emit('close')
  })
  const destroy = vi.fn(() => {
    emitter.emit('close')
  })
  const response = Object.assign(emitter, { write, end, destroy, writeHead: vi.fn() })

  return { response: response as unknown as ServerResponse, chunks, write, end, destroy }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('bounded resumable SSE', () => {
  it('replays only events newer than the snapshot cursor and then streams live state', () => {
    const stream = new EventStream()
    stream.emit('progress', { active: true, stage: 'first' })
    const cursor = stream.sequence
    stream.emit('progress', { active: true, stage: 'second' })
    const client = responseFixture()
    stream.connect(client.response, cursor, () => true)
    stream.emit('progress', { active: false, stage: 'third' })
    const text = client.chunks.join('')
    expect(text).not.toContain('first')
    expect(text).toContain('id: 2\nevent: progress')
    expect(text).toContain('id: 3\nevent: progress')
    stream.close()
    expect(client.end).toHaveBeenCalledOnce()
  })

  it('requires resynchronization after overflow or a future cursor', () => {
    const stream = new EventStream()
    for (let index = 0; index < 300; index++) {
      stream.emit('progress', { active: true, stage: String(index) })
    }
    for (const after of [0, 301]) {
      const client = responseFixture()
      stream.connect(client.response, after, () => true)
      expect(client.chunks.join('')).toBe('event: resync\ndata: {}\n\n')
      expect(client.end).toHaveBeenCalledOnce()
    }
    stream.close()
  })

  it('bounds bytes as well as frame count and disconnects slow consumers instead of queuing', () => {
    const stream = new EventStream()
    stream.emit('progress', { active: true, stage: 'x'.repeat(1024 * 1024) })
    const old = responseFixture()
    stream.connect(old.response, 0, () => true)
    expect(old.chunks.join('')).toContain('resync')
    const slow = responseFixture()
    stream.connect(slow.response, stream.sequence, () => true)
    slow.write.mockReturnValue(false)
    stream.emit('progress', { active: false, stage: 'done' })
    expect(slow.destroy).toHaveBeenCalledOnce()
    stream.close()
  })

  it('sends heartbeat, expires sessions, and checks revocation before every event', () => {
    vi.useFakeTimers()
    const sessions = new Sessions()
    const session = sessions.create()
    const stream = new EventStream()
    const client = responseFixture()
    stream.connect(client.response, 0, () => sessions.valid(session))
    vi.advanceTimersByTime(15_000)
    expect(client.chunks.join('')).toContain(': heartbeat')
    sessions.remove(session)
    stream.emit('progress', { active: true, stage: 'private-after-logout' })
    expect(client.destroy).toHaveBeenCalledOnce()
    expect(client.chunks.join('')).not.toContain('private-after-logout')
    const expired = responseFixture()
    const secondSession = sessions.create()
    stream.connect(expired.response, stream.sequence, () => sessions.valid(secondSession))
    vi.advanceTimersByTime(8 * 3600_000)
    expect(expired.destroy).toHaveBeenCalledOnce()
    expect(() => sessions.get(`gate_session=${secondSession.id}`)).toThrow()
    stream.close()
  })

  it('limits open streams and releases slots and timers on disconnect', () => {
    vi.useFakeTimers()
    const stream = new EventStream()
    const clients = Array.from({ length: 16 }, () => responseFixture())
    for (const client of clients) {
      stream.connect(client.response, 0, () => true)
    }
    const overflow = responseFixture()
    expect(() => stream.connect(overflow.response, 0, () => true)).toThrow()
    expect(overflow.chunks).toEqual([])
    clients[0].destroy()
    stream.connect(overflow.response, 0, () => true)
    stream.close()
    expect(vi.getTimerCount()).toBe(0)
  })
})
