import fs from 'node:fs/promises'
import { createReadStream, createWriteStream } from 'node:fs'
import path from 'node:path'
import { Transform, type Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import * as yauzl from 'yauzl'
import * as yazl from 'yazl'
import CRC32 from 'crc-32'
import { inside, rejectLinks, walk } from './filesystem'
import { AppError, invariant } from '../utils/errors'

export async function createArchive(root: string, target: string, manifest?: object): Promise<void> {
  const files = await walk(root)
  const zip = new yazl.ZipFile()
  const output = createWriteStream(target, { flags: 'wx' })
  // yazl exposes a Node Readable; its type package still declares the legacy ReadableStream.
  const stream = zip.outputStream as Readable
  const completion = pipeline(stream, output)
  zip.on('error', (error) => stream.destroy(error))
  try {
    if (manifest) zip.addBuffer(Buffer.from(JSON.stringify(manifest, null, 2)), 'manifest.json')
    for (const file of files) zip.addFile(file.absolute, `${manifest ? 'Saved/' : ''}${file.relative}`)
    zip.end()
    await completion
  } catch (error) { stream.destroy(); output.destroy(); await completion.catch(() => {}); await fs.rm(target, { force: true }); throw error }
}
export async function extractArchive(archive: string, destination: string, maxBytes = 20 * 1024 ** 3, signal?: AbortSignal): Promise<void> {
  await rejectLinks(destination)
  await fs.mkdir(destination, { recursive: true })
  const zip = await new Promise<yauzl.ZipFile>((resolve, reject) => yauzl.open(archive, { lazyEntries: true, strictFileNames: true, validateEntrySizes: true }, (err, value) => err ? reject(err) : resolve(value!)))
  let total = 0, count = 0
  const names = new Set<string>()
  await new Promise<void>((resolve, reject) => {
    let settled = false
    const fail = (error: unknown): void => { if (!settled) { settled = true; zip.close(); reject(error) } }
    zip.on('error', fail)
    zip.on('end', () => { settled = true; resolve() })
    zip.on('entry', (entry: yauzl.Entry) => {
      void (async () => {
        signal?.throwIfAborted()
        invariant(++count <= 100000, 'ARCHIVE_LIMIT', 'В архиве слишком много файлов.')
        const directory = entry.fileName.endsWith('/')
        const name = directory ? entry.fileName.slice(0, -1) : entry.fileName
        const dest = inside(destination, name)
        invariant(!names.has(name.toLowerCase()), 'ARCHIVE_DUPLICATE', 'Архив содержит дублирующиеся пути.')
        names.add(name.toLowerCase())
        const mode = (entry.externalFileAttributes >>> 16) & 0xf000
        invariant(mode !== 0xa000 && (mode === 0 || mode === 0x8000 || mode === 0x4000), 'ARCHIVE_LINK', 'Ссылки и специальные файлы в архиве запрещены.')
        invariant(!entry.isEncrypted(), 'ARCHIVE_ENCRYPTED', 'Архивы с паролем не поддерживаются.')
        total += entry.uncompressedSize
        invariant(total <= maxBytes, 'ARCHIVE_LIMIT', 'Распакованный архив превышает допустимый размер или свободное место.')
        await rejectLinks(dest)
        if (directory) await fs.mkdir(dest, { recursive: true })
        else {
          await fs.mkdir(path.dirname(dest), { recursive: true })
          const input = await new Promise<import('node:stream').Readable>((res, rej) => zip.openReadStream(entry, (err, stream) => err ? rej(err) : res(stream!)))
          let size = 0, crc = 0
          const check = new Transform({ transform(chunk: Buffer, _encoding, callback) {
            size += chunk.length
            if (size > entry.uncompressedSize) return callback(new AppError('ARCHIVE_SIZE', 'Неверный размер файла в архиве.'))
            crc = CRC32.buf(chunk, crc); callback(null, chunk)
          } })
          await pipeline(input, check, createWriteStream(dest, { flags: 'wx' }), { signal })
          invariant(size === entry.uncompressedSize && (crc >>> 0) === entry.crc32, 'ARCHIVE_CRC', 'Резервная копия повреждена: проверка CRC не пройдена.')
        }
        zip.readEntry()
      })().catch(fail)
    })
    zip.readEntry()
  }).finally(() => zip.close())
}
export async function copyArchive(source: string, target: string): Promise<void> { await pipeline(createReadStream(source), createWriteStream(target)) }
