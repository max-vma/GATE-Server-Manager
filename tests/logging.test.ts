import fs from 'node:fs/promises'
import path from 'node:path'
import { PassThrough } from 'node:stream'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { LogService } from '../src/main/logging'
import { RotatingFileSink } from '../src/main/logging/file-sink'
import { LogLineBuffer } from '../src/main/logging/line-buffer'
import type { LogLine } from '../src/shared/types'
import { temporaryDirectory } from './fixtures/temporary-directory'

let temp: string
let logs: LogService

beforeEach(async () => {
  temp = await temporaryDirectory('gate-logger-')
})

afterEach(async () => {
  logs.dispose()
  await fs.rm(temp, { recursive: true, force: true })
})

describe('independent rotating logger', () => {
  it('discards incomplete oversized lines and tail-window fragments instead of slicing secrets', async () => {
    logs = new LogService(() => {}, new RotatingFileSink({ directory: temp }))
    logs.secrets = ['fixture-secret']
    const stream = new PassThrough()
    logs.attach(stream, 'server')
    stream.write(`${'x'.repeat(8190)}fixture-`)
    stream.write('secret\nnext fixture-')
    const ended = new Promise<void>((resolve) => stream.once('end', resolve))
    stream.end('secret\n')
    await ended
    await logs.close()
    expect(logs.lines.map((line) => line.text)).toEqual(['next [REDACTED]'])
    const buffer = new LogLineBuffer(true)
    expect(buffer.push('partial secret\nwhole line\n')).toEqual(['whole line'])
  })

  it('masks secrets before truncation and persistence and respects file log levels', async () => {
    logs = new LogService(() => {}, new RotatingFileSink({ directory: temp }))
    logs.secrets = ['long-fixture-secret']
    logs.setLevel('warn')
    logs.add('hidden debug', 'app', 'DEBUG')
    logs.add(`${'x'.repeat(8180)}long-fixture-secret`, 'app', 'ERROR')
    logs.add('-ServerPassword="other fixture password"', 'installation', 'WARNING')
    await logs.close()
    const text = await fs.readFile(path.join(temp, 'main.log'), 'utf8')
    expect(text).not.toContain('long-fixture-secret')
    expect(text).not.toContain('long-fixture')
    expect(text).not.toContain('other fixture password')
    expect(text).not.toContain('hidden debug')
    expect(logs.lines.at(1)?.text).toContain('[REDACTED]')
  })

  it('rotates a bounded number of files and drains queued writes in order', async () => {
    logs = new LogService(
      () => {},
      new RotatingFileSink({ directory: temp, maxBytes: 180, retainedFiles: 2 }),
    )
    for (let index = 0; index < 10; index += 1)
      logs.add(`fixture-${index}-${'x'.repeat(40)}`, 'app', 'INFO')
    await logs.close()
    expect((await fs.readdir(temp)).sort()).toEqual(['main.log', 'main.log.1', 'main.log.2'])
    const latest = JSON.parse(
      (await fs.readFile(path.join(temp, 'main.log'), 'utf8')).trim(),
    ) as LogLine
    expect(latest.text).toContain('fixture-9-')
    expect(await fs.readFile(path.join(temp, 'main.log.1'), 'utf8')).toContain('fixture-8-')
  })

  it('refuses a linked log destination without writing outside it', async () => {
    const actual = path.join(temp, 'actual')
    const linked = path.join(temp, 'linked')
    await fs.mkdir(actual)
    await fs.symlink(actual, linked, 'junction')
    logs = new LogService(() => {}, new RotatingFileSink({ directory: linked }))
    logs.add('must not escape')
    await expect(logs.close()).rejects.toMatchObject({ code: 'LOG_WRITE_FAILED' })
    expect(await fs.readdir(actual)).toEqual([])
  })
})
