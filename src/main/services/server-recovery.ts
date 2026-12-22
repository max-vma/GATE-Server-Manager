import fs from 'node:fs/promises'
import path from 'node:path'

import { serverConfigSchema } from '../../shared/schemas'
import { abiotic } from '../games/abiotic-factor/adapter'
import { errorMessage } from '../utils/errors'
import type { LogService } from './logging'
import { identitySchema, type ProcessDriver, type ProcessIdentity } from './process-driver'
import { launchConfigOf, sameProcess } from './server-policy'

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
    const found = (await driver.inspect(abiotic.executable(root))).find((candidate) =>
      sameProcess(saved, candidate),
    )

    if (!found) return null
    logs.tail(path.join(abiotic.saved(root), 'Logs'))

    return {
      identity: found,
      launchConfig: savedConfig.success ? launchConfigOf(savedConfig.data) : undefined,
    }
  } catch (error) {
    logs.add(`Восстановление процесса: ${errorMessage(error, String(error))}`, 'app', 'WARNING')

    return null
  }
}
