import fs from 'node:fs/promises'
import path from 'node:path'

import { serverConfigSchema } from '../../shared/server/config'
import { executable, logs as logsPath } from '../abiotic'
import type { LogService } from '../logging'
import { identitySchema, type ProcessDriver, type ProcessIdentity } from '../process-driver'
import { errorMessage } from '../utils/errors'
import { launchConfigOf, sameProcess } from './policy'

export interface RecoveredProcess {
  identity: ProcessIdentity
  launchConfig?: ReturnType<typeof launchConfigOf>
}

export async function recoverProcess(
  record: string,
  root: string,
  driver: ProcessDriver,
  logs: LogService,
): Promise<RecoveredProcess | null> {
  try {
    const raw: unknown = JSON.parse(await fs.readFile(record, 'utf8'))
    const saved = identitySchema.parse(raw)
    const savedConfig = serverConfigSchema.safeParse(
      typeof raw === 'object' && raw !== null && 'config' in raw ? raw.config : {},
    )
    const found = (await driver.inspect(executable(root))).find((candidate) =>
      sameProcess(saved, candidate),
    )

    if (!found) return null
    logs.tail(path.join(logsPath(root), 'Logs'))

    return {
      identity: found,
      launchConfig: savedConfig.success ? launchConfigOf(savedConfig.data) : undefined,
    }
  } catch (error) {
    logs.add(`Process recovery: ${errorMessage(error, String(error))}`, 'app', 'WARNING')

    return null
  }
}
