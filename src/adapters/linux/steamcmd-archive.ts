import { execFile } from 'node:child_process'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { pipeline } from 'node:stream/promises'
import { promisify } from 'node:util'

import { rejectLinks } from '../../main/infra/filesystem'
import { invariant } from '../../main/utils/errors'
import type { InstallProgress } from '../../shared/types'

const execFileAsync = promisify(execFile)
const STEAMCMD_URL = 'https://steamcdn-a.akamaihd.net/client/installer/steamcmd_linux.tar.gz'
const DOWNLOAD_LIMIT_BYTES = 100 * 1024 ** 2
const MAX_EXTRACTED_BYTES = 500 * 1024 ** 2
const DOWNLOAD_TIMEOUT_MS = 120_000

export function validateTarEntries(output: string, details: string): void {
  const entries = output.split(/\r?\n/).filter(Boolean)
  const metadata = details.split(/\r?\n/).filter(Boolean)

  invariant(entries.length > 0, 'ARCHIVE_INVALID', 'Linux SteamCMD archive is empty.')
  invariant(
    entries.length === metadata.length,
    'ARCHIVE_INVALID',
    'SteamCMD archive listing is invalid.',
  )
  let totalBytes = 0

  for (const [index, entry] of entries.entries()) {
    const normalized = path.posix.normalize(entry)
    const row = metadata[index]
    const size = Number(row.split(/\s+/)[2])

    invariant(
      !path.posix.isAbsolute(entry) &&
        normalized !== '..' &&
        !normalized.startsWith('../') &&
        normalized === entry &&
        (row.startsWith('-') || row.startsWith('d')) &&
        Number.isSafeInteger(size) &&
        size >= 0,
      'ARCHIVE_INVALID',
      'Linux SteamCMD archive contains an unsafe path.',
    )
    totalBytes += size
    invariant(
      totalBytes <= MAX_EXTRACTED_BYTES,
      'ARCHIVE_INVALID',
      'Linux SteamCMD archive exceeds the extraction limit.',
    )
  }
}

async function fetchArchive(archive: string, signal: AbortSignal): Promise<void> {
  const response = await fetch(STEAMCMD_URL, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS)]),
  })

  invariant(response.ok, 'NETWORK', 'Failed to download Linux SteamCMD from Valve servers.')
  invariant(new URL(response.url).protocol === 'https:', 'NETWORK', 'Invalid SteamCMD source.')
  invariant(response.body, 'NETWORK', 'SteamCMD download returned an empty response.')
  let received = 0

  await pipeline(
    response.body,
    async function* (source) {
      for await (const chunk of source) {
        received += chunk.length
        invariant(
          received <= DOWNLOAD_LIMIT_BYTES,
          'DOWNLOAD_LIMIT',
          'Linux SteamCMD archive exceeds allowed size.',
        )
        yield chunk
      }
    },
    createWriteStream(archive),
    { signal },
  )
}

async function unpackArchive(archive: string, staging: string): Promise<void> {
  const listed = await execFileAsync('tar', ['-tzf', archive], {
    shell: false,
    timeout: 30_000,
    maxBuffer: 2 * 1024 * 1024,
    encoding: 'utf8',
  })
  const details = await execFileAsync('tar', ['-tvzf', archive], {
    shell: false,
    timeout: 30_000,
    maxBuffer: 2 * 1024 * 1024,
    encoding: 'utf8',
  })

  validateTarEntries(listed.stdout, details.stdout)
  await execFileAsync(
    'tar',
    ['-xzf', archive, '--no-same-owner', '--no-same-permissions', '-C', staging],
    { shell: false, timeout: 60_000, maxBuffer: 1024 * 1024 },
  )
  await rejectLinks(staging)
  const steamcmd = await fs.stat(path.join(staging, 'steamcmd.sh'))

  invariant(steamcmd.isFile(), 'ARCHIVE_INVALID', 'Valve archive does not contain steamcmd.sh.')
}

export async function downloadLinuxSteamCmd(
  directory: string,
  signal: AbortSignal,
  report: (progress: InstallProgress) => void,
): Promise<void> {
  const temporary = await fs.mkdtemp(path.join(directory, '.gate-download-'))
  const archive = path.join(temporary, 'steamcmd_linux.tar.gz')
  const staging = path.join(temporary, 'extract')

  report({ active: true, stage: 'Downloading Linux SteamCMD from Valve' })

  try {
    await fetchArchive(archive, signal)
    await fs.mkdir(staging)
    report({ active: true, stage: 'Extracting Linux SteamCMD' })
    await unpackArchive(archive, staging)
    const entries = await fs.readdir(staging, { withFileTypes: true })

    for (const entry of entries) {
      await fs.cp(path.join(staging, entry.name), path.join(directory, entry.name), {
        recursive: true,
        force: false,
        errorOnExist: true,
      })
    }

    await fs.chmod(path.join(directory, 'steamcmd.sh'), 0o700)
  } finally {
    await fs.rm(temporary, { recursive: true, force: true })
  }
}
