import { PassThrough } from 'node:stream'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { LauncherChannel } from '../src/backend/launcher-channel'

const token = 'a'.repeat(64)
const details = { origin: 'http://127.0.0.1:3210', instance: 'fixture', dataDirectory: 'fixture' }

function fixture() {
  const input = new PassThrough()
  const output = new PassThrough()
  const shutdown = vi.fn()
  let text = ''
  output.on('data', (chunk: Buffer) => {
    text += chunk.toString()
  })
  const channel = new LauncherChannel({ input, output, shutdown })
  const send = (type: string, secret = token) =>
    input.write(`${JSON.stringify({ type, token: secret })}\n`)

  return { input, output, channel, shutdown, send, text: () => text }
}

afterEach(() => vi.useRealTimers())

describe('private native launcher channel', () => {
  it('does not publish an administrator reply after parent loss during setup', async () => {
    const f = fixture()
    let finish: (() => void) | undefined
    const pending = new Promise<void>((resolve) => {
      finish = resolve
    })
    f.send('initialize')
    await f.channel.ready(details, () => pending)
    f.input.write(
      `${JSON.stringify({ type: 'setup-admin', token, password: 'private-password-fixture' })}\n`,
    )
    f.input.emit('end')
    finish!()
    await pending
    await Promise.resolve()
    expect(f.shutdown).toHaveBeenCalledOnce()
    expect(f.text()).not.toContain('admin-configured')
  })

  it('sets up an administrator only after ready and authenticated input, without echoing the password', async () => {
    const f = fixture()
    const password = 'native-private-пароль'
    const setup = vi.fn(async () => {})
    f.send('initialize')
    await f.channel.ready({ ...details, adminConfigured: false }, setup)
    f.input.write(`${JSON.stringify({ type: 'setup-admin', token, password })}\n`)
    await vi.waitFor(() => expect(f.text()).toContain('admin-configured'))
    expect(setup).toHaveBeenCalledExactlyOnceWith(password)
    expect(f.text()).toContain('"ok":true')
    expect(f.text()).not.toContain(password)
    f.send('shutdown')
  })

  it('does not call administrator setup with a foreign token or before ready', async () => {
    for (const ready of [true, false]) {
      const f = fixture()
      const setup = vi.fn(async () => {})
      f.send('initialize')
      if (ready) await f.channel.ready(details, setup)
      f.input.write(
        `${JSON.stringify({
          type: 'setup-admin',
          token: ready ? 'b'.repeat(64) : token,
          password: 'private-fixture-password',
        })}\n`,
      )
      expect(setup).not.toHaveBeenCalled()
      expect(f.shutdown).toHaveBeenCalledOnce()
    }
  })

  it('returns a generic setup rejection and drains on parent loss during setup', async () => {
    const f = fixture()
    const password = 'private-fixture-password'
    f.send('initialize')
    await f.channel.ready(details, async () => {
      throw new Error(password)
    })
    f.input.write(`${JSON.stringify({ type: 'setup-admin', token, password })}\n`)
    await vi.waitFor(() => expect(f.text()).toContain('"ok":false'))
    expect(f.text()).not.toContain(password)
    f.input.emit('end')
    expect(f.shutdown).toHaveBeenCalledOnce()
  })

  it('waits for a fragmented authenticated handshake before publishing instance identity', async () => {
    const f = fixture()
    const ready = f.channel.ready(details)
    expect(f.text()).toBe('')
    const message = JSON.stringify({ type: 'initialize', token })
    f.input.write(message.slice(0, 20))
    expect(f.text()).toBe('')
    f.input.write(`${message.slice(20)}\n`)
    await ready
    expect(JSON.parse(f.text())).toEqual({ type: 'ready', token, ...details })
    expect(f.shutdown).not.toHaveBeenCalled()
    f.send('shutdown')
    expect(f.shutdown).toHaveBeenCalledOnce()
  })

  it('does not emit identity before initialization and handles parent loss once', async () => {
    const f = fixture()
    const ready = expect(f.channel.ready(details)).rejects.toThrow('not initialized')
    f.input.emit('end')
    f.input.emit('error', new Error('fixture parent gone'))
    await ready
    expect(f.text()).toBe('')
    expect(f.shutdown).toHaveBeenCalledOnce()
  })

  it.each([
    'not json\n',
    `${JSON.stringify({ type: 'initialize', token: 'short' })}\n`,
    `${JSON.stringify({ type: 'initialize', token, command: 'arbitrary' })}\n`,
    `${JSON.stringify({ type: 'shutdown', token })}\n`,
    'x'.repeat(4097),
  ])('fails closed on malformed or oversized protocol input', async (message) => {
    const f = fixture()
    f.input.write(message)
    expect(f.shutdown).toHaveBeenCalledOnce()
    expect(f.text()).toBe('')
    await expect(f.channel.ready(details)).rejects.toThrow('not initialized')
  })

  it('rejects replayed initialization and a mismatched shutdown secret', () => {
    for (const action of ['initialize', 'shutdown']) {
      const f = fixture()
      f.send('initialize')
      f.send(action, 'b'.repeat(64))
      expect(f.shutdown).toHaveBeenCalledOnce()
      expect(f.text()).toBe('')
    }
  })

  it('times out without a handshake and rejects late data', async () => {
    vi.useFakeTimers()
    const f = fixture()
    vi.advanceTimersByTime(10_000)
    f.send('initialize')
    expect(f.shutdown).toHaveBeenCalledOnce()
    await expect(f.channel.ready(details)).rejects.toThrow('not initialized')
  })

  it('drains on output failure without reflecting the secret into an error', async () => {
    const f = fixture()
    f.send('initialize')
    f.output.emit('error', new Error('fixture output failed'))
    f.output.emit('error', new Error('fixture repeated pipe error'))
    expect(f.shutdown).toHaveBeenCalledOnce()
    await expect(f.channel.ready(details)).rejects.toThrow('not initialized')
  })
})
