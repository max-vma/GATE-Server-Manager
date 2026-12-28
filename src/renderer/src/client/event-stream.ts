import type { Events } from '../../../shared/contracts'
import type { Snapshot } from '../../../shared/types'
import type { PublicSnapshot } from '../../../shared/web-contracts'
import { formConfig } from './config'
import { refreshResources, useConnection } from './state'
import { failure, http, type Session } from './transport'

const bus = new EventTarget()
let source: EventSource | undefined
let generation = 0
const checking = new WeakSet<EventSource>()

export function subscribe<K extends keyof Events>(
  name: K,
  callback: (value: Events[K]) => void,
): () => void {
  const listener = (event: Event): void => {
    callback((event as CustomEvent<Events[K]>).detail)
  }

  bus.addEventListener(name, listener)

  return () => bus.removeEventListener(name, listener)
}

export function stopEvents(): void {
  generation++
  source?.close()
  source = undefined
}

function connect(instance: string, sequence: number, logSequence: number): void {
  source = new EventSource(`/api/events?instance=${instance}&after=${sequence}`)
  let cursor = sequence
  const current = source

  for (const name of ['status', 'logs', 'progress', 'metrics', 'operation']) {
    current.addEventListener(name, (event: MessageEvent<string>) => {
      const id = Number(event.lastEventId)

      if (id <= cursor) {
        return
      }

      cursor = id
      const value = JSON.parse(event.data) as unknown

      if (name === 'operation') {
        if ((value as { status: string }).status !== 'running') {
          refreshResources()
        }
      } else {
        const detail =
          name === 'logs'
            ? (value as Events['logs']).filter((line) => line.id > logSequence)
            : value

        bus.dispatchEvent(new CustomEvent(name, { detail }))
      }
    })
  }

  current.addEventListener('resync', () => {
    stopEvents()
    refreshResources()
  })
  current.onopen = () => useConnection.setState({ status: 'connected' })

  current.onerror = () => checkConnection(current)
}

function checkConnection(current: EventSource): void {
  useConnection.setState({ status: 'disconnected' })

  if (checking.has(current)) {
    return
  }

  checking.add(current)
  void http
    .request<Session>('/api/auth/session')
    .then((session) => {
      if (source !== current) {
        return
      }

      const restarted = http.session?.instance !== session.instance

      http.session = session

      if (restarted) {
        stopEvents()
        refreshResources()
      }
    })
    .catch(() => {
      if (useConnection.getState().status === 'expired') {
        current.close()
      }
    })
    .finally(() => checking.delete(current))
}

export async function snapshot() {
  stopEvents()
  const current = generation

  try {
    const response = await http.request<{
      instance: string
      sequence: number
      logSequence: number
      snapshot:
        | { ok: true; data: PublicSnapshot }
        | { ok: false; error: { code: string; message: string; details: string } }
    }>('/api/snapshot')

    if (!response.snapshot.ok) {
      return response.snapshot
    }

    if (current === generation) {
      http.configurationRevision = response.snapshot.data.app.configurationRevision
      http.settingsRevision = response.snapshot.data.app.settingsRevision
      connect(response.instance, response.sequence, response.logSequence)
    }

    const data: Snapshot = {
      ...response.snapshot.data,
      config: formConfig(response.snapshot.data.config),
    }

    return { ok: true as const, data }
  } catch {
    return failure('CONNECTION', 'Нет соединения с backend.')
  }
}
