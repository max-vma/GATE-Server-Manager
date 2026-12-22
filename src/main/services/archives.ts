import { createReadStream, createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { type Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

import CRC32 from 'crc-32'
import * as yauzl from 'yauzl'
import * as yazl from 'yazl'

import { AppError, invariant } from '../utils/errors'
import { inside, rejectLinks, walk } from './filesystem'

const DEFAULT_MAX_BYTES = 20 * 1024 ** 3
const MAX_ENTRIES = 100000

interface ExtractState {
  total: number
  count: number
  names: Set<string>
}

interface ExtractContext {
  zip: yauzl.ZipFile
  destination: string
  maxBytes: number
  signal?: AbortSignal
  state: ExtractState
}

function toError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value))
}

export async function createArchive(
  root: string,
  target: string,
  manifest?: object,
): Promise<void> {
  const files = await walk(root)
  const zip = new yazl.ZipFile()
  const output = createWriteStream(target, { flags: 'wx' })
  // yazl exposes a Node Readable; its type package still declares the legacy ReadableStream.
  const stream = zip.outputStream as Readable
  const completion = pipeline(stream, output)

  zip.on('error', (error: unknown) => stream.destroy(toError(error)))

  try {
    if (manifest) zip.addBuffer(Buffer.from(JSON.stringify(manifest, null, 2)), 'manifest.json')
    for (const file of files)
      zip.addFile(file.absolute, `${manifest ? 'Saved/' : ''}${file.relative}`)
    zip.end()
    await completion
  } catch (error) {
    stream.destroy()
    output.destroy()
    await completion.catch(() => {})
    await fs.rm(target, { force: true })
    throw error
  }
}

function openZip(archive: string): Promise<yauzl.ZipFile> {
  return new Promise((resolve, reject) =>
    yauzl.open(
      archive,
      { lazyEntries: true, strictFileNames: true, validateEntrySizes: true },
      (error, value) => (error ? reject(toError(error)) : resolve(value)),
    ),
  )
}

function prepareEntry(
  entry: yauzl.Entry,
  destination: string,
  maxBytes: number,
  state: ExtractState,
): { dest: string; directory: boolean } {
  state.count += 1
  invariant(state.count <= MAX_ENTRIES, 'ARCHIVE_LIMIT', 'В архиве слишком много файлов.')
  const directory = entry.fileName.endsWith('/')
  const name = directory ? entry.fileName.slice(0, -1) : entry.fileName
  const dest = inside(destination, name)

  invariant(
    !state.names.has(name.toLowerCase()),
    'ARCHIVE_DUPLICATE',
    'Архив содержит дублирующиеся пути.',
  )
  state.names.add(name.toLowerCase())
  const mode = (entry.externalFileAttributes >>> 16) & 0xf000

  invariant(
    mode !== 0xa000 && (mode === 0 || mode === 0x8000 || mode === 0x4000),
    'ARCHIVE_LINK',
    'Ссылки и специальные файлы в архиве запрещены.',
  )
  invariant(!entry.isEncrypted(), 'ARCHIVE_ENCRYPTED', 'Архивы с паролем не поддерживаются.')
  state.total += entry.uncompressedSize
  invariant(
    state.total <= maxBytes,
    'ARCHIVE_LIMIT',
    'Распакованный архив превышает допустимый размер или свободное место.',
  )

  return { dest, directory }
}

async function extractFile(
  zip: yauzl.ZipFile,
  entry: yauzl.Entry,
  dest: string,
  signal?: AbortSignal,
): Promise<void> {
  const input = await new Promise<Readable>((resolve, reject) =>
    zip.openReadStream(entry, (error, stream) => {
      if (error) reject(toError(error))
      else resolve(stream)
    }),
  )
  let size = 0
  let crc = 0
  const check = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      size += chunk.length

      if (size > entry.uncompressedSize) {
        callback(new AppError('ARCHIVE_SIZE', 'Неверный размер файла в архиве.'))

        return
      }

      crc = CRC32.buf(chunk, crc)
      callback(null, chunk)
    },
  })

  await pipeline(input, check, createWriteStream(dest, { flags: 'wx' }), { signal })
  invariant(
    size === entry.uncompressedSize && crc >>> 0 === entry.crc32,
    'ARCHIVE_CRC',
    'Резервная копия повреждена: проверка CRC не пройдена.',
  )
}

async function extractEntry(context: ExtractContext, entry: yauzl.Entry): Promise<void> {
  context.signal?.throwIfAborted()
  const { dest, directory } = prepareEntry(
    entry,
    context.destination,
    context.maxBytes,
    context.state,
  )

  await rejectLinks(dest)

  if (directory) {
    await fs.mkdir(dest, { recursive: true })
  } else {
    await fs.mkdir(path.dirname(dest), { recursive: true })
    await extractFile(context.zip, entry, dest, context.signal)
  }

  context.zip.readEntry()
}

async function readEntries(context: ExtractContext): Promise<void> {
  const { zip } = context

  await new Promise<void>((resolve, reject) => {
    let settled = false

    const fail = (error: unknown): void => {
      if (settled) return
      settled = true
      zip.close()
      reject(toError(error))
    }

    zip.on('error', fail)
    zip.on('end', () => {
      settled = true
      resolve()
    })
    zip.on('entry', (entry: yauzl.Entry) => {
      void extractEntry(context, entry).catch(fail)
    })
    zip.readEntry()
  })
}

export async function extractArchive(
  archive: string,
  destination: string,
  maxBytes = DEFAULT_MAX_BYTES,
  signal?: AbortSignal,
): Promise<void> {
  await rejectLinks(destination)
  await fs.mkdir(destination, { recursive: true })
  const zip = await openZip(archive)
  const context: ExtractContext = {
    zip,
    destination,
    maxBytes,
    signal,
    state: { total: 0, count: 0, names: new Set<string>() },
  }

  try {
    await readEntries(context)
  } finally {
    zip.close()
  }
}

export async function copyArchive(source: string, target: string): Promise<void> {
  await pipeline(createReadStream(source), createWriteStream(target))
}
