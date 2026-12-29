import fs from 'node:fs/promises'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { REMEMBER_SECONDS, RememberedDevices } from '../src/backend/http/remembered-devices'
import { temporaryDirectory } from './fixtures/temporary-directory'

let root: string
let devices: RememberedDevices
const origin = 'http://127.0.0.1:3210'

beforeEach(async () => {
  root = await temporaryDirectory('gate-remember-')
  devices = new RememberedDevices(root, () => 'a'.repeat(64))
})

afterEach(async () => {
  vi.restoreAllMocks()
  await fs.rm(root, { recursive: true, force: true })
})

describe('bounded persistent browser credentials', () => {
  it('limits active devices, allows revocation and never stores the bearer', async () => {
    const first = await devices.create(origin)
    for (let index = 1; index < 32; index++) await devices.create(origin)
    await expect(devices.create(origin)).rejects.toMatchObject({ code: 'RATE_LIMIT' })
    const record = await fs.readFile(
      path.join(root, 'remembered-devices', `${first.id}.json`),
      'utf8',
    )
    expect(record).not.toContain(first.token)
    expect(await devices.verify(first.token, origin)).toBe(first.id)
    expect(await devices.verify(first.token, 'http://192.168.1.20:3210')).toBeUndefined()
    await devices.remove(first.token)
    expect(await devices.verify(first.token, origin)).toBeUndefined()
    const lan = await devices.create('http://192.168.1.20:3210')
    expect(await devices.verify(lan.token, 'http://192.168.1.20:3210')).toBe(lan.id)
  })

  it('prunes expired recognized records but preserves unknown files', async () => {
    const first = await devices.create(origin)
    const unknown = path.join(root, 'remembered-devices', 'operator-notes.txt')
    await fs.writeFile(unknown, 'preserve')
    const now = Date.now()
    vi.spyOn(Date, 'now').mockReturnValue(now + REMEMBER_SECONDS * 1000 + 1)
    expect(await devices.verify(first.token, origin)).toBeUndefined()
    await devices.create(origin)
    await expect(
      fs.stat(path.join(root, 'remembered-devices', `${first.id}.json`)),
    ).rejects.toThrow()
    expect(await fs.readFile(unknown, 'utf8')).toBe('preserve')
  })

  it('rejects malformed cookie values without using them as paths', async () => {
    expect(await devices.verify('../escape', origin)).toBeUndefined()
    expect(await devices.verify('a'.repeat(65), origin)).toBeUndefined()
    expect(await devices.remove(undefined)).toBeUndefined()
    await expect(devices.removeId('../escape')).rejects.toMatchObject({ code: 'AUTH_STORAGE' })
    expect(await fs.readdir(root)).toEqual([])
  })

  it('refuses a junction at the credential directory and leaves its target untouched', async () => {
    const target = path.join(root, 'outside')
    await fs.mkdir(target)
    await fs.writeFile(path.join(target, 'fixture.txt'), 'preserve')
    await fs.symlink(target, path.join(root, 'remembered-devices'), 'junction')
    await expect(devices.create(origin)).rejects.toMatchObject({ code: 'LINK_PATH' })
    expect(await fs.readdir(target)).toEqual(['fixture.txt'])
  })
})
