import type { Settings } from '../../shared/schemas'
import type { LogLine } from '../../shared/types'

export interface LogSink {
  write(line: LogLine): void
  setLevel(level: Settings['logLevel']): void
  flush(): Promise<void>
}

export const silentLogSink: LogSink = {
  write: () => {},
  setLevel: () => {},
  flush: async () => {},
}
