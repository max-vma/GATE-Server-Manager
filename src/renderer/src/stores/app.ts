import { create } from 'zustand'

import type { LogLine, Metrics, Result, Snapshot } from '../../../shared/types'
import { api } from '../client'
import { onRefresh } from '../client/state'

interface AppStore {
  snapshot: Snapshot | null
  logs: LogLine[]
  metrics: Metrics[]
  busy: number
  error: { code: string; message: string; details: string } | null
  dirty: boolean
  load: () => Promise<void>
  subscribe: () => () => void
  setDirty: (dirty: boolean) => void
  clearError: () => void
}

function mergeLogs(previous: LogLine[], next: LogLine[]): LogLine[] {
  return [...new Map([...previous, ...next].map((line) => [line.id, line])).values()].slice(-5000)
}

function mergeMetrics(previous: Metrics[], next: Metrics): Metrics[] {
  return [...new Map([...previous, next].map((value) => [value.time, value])).values()].slice(-180)
}

let loadGeneration = 0

export const useAppStore = create<AppStore>((set) => ({
  snapshot: null,
  logs: [],
  metrics: [],
  busy: 0,
  error: null,
  dirty: false,
  load: async () => {
    const generation = ++loadGeneration
    const result = await api.app.snapshot()

    if (generation !== loadGeneration) {
      return
    }

    if (result.ok)
      set((state) => ({
        snapshot: {
          ...result.data,
          config:
            JSON.stringify(state.snapshot?.config) === JSON.stringify(result.data.config)
              ? (state.snapshot?.config ?? result.data.config)
              : result.data.config,
        },
        logs: result.data.logs,
        metrics: result.data.metrics,
      }))
    else set({ error: result.error })
  },
  setDirty: (dirty) => set({ dirty }),
  clearError: () => set({ error: null }),
  subscribe: () => {
    const off = [
      api.server.onStatusChange((server) =>
        set((s) => ({ snapshot: s.snapshot ? { ...s.snapshot, server } : null })),
      ),
      api.server.onLog((logs) => set((s) => ({ logs: mergeLogs(s.logs, logs) }))),
      api.installation.onProgress((progress) =>
        set((s) => ({ snapshot: s.snapshot ? { ...s.snapshot, progress } : null })),
      ),
      api.monitoring.onMetrics((metric) =>
        set((s) => ({ metrics: mergeMetrics(s.metrics, metric) })),
      ),
      onRefresh(() => {
        void useAppStore.getState().load()
      }),
    ]

    return () => off.forEach((unsubscribe) => unsubscribe())
  },
}))

export async function unwrap<T>(promise: Promise<Result<T>>): Promise<T> {
  const result = await promise

  if (!result.ok) {
    useAppStore.setState({ error: result.error })
    throw new Error(result.error.message)
  }

  return result.data
}

export async function perform<T>(
  action: () => Promise<Result<T>>,
  refresh = true,
): Promise<T | undefined> {
  useAppStore.setState((s) => ({ busy: s.busy + 1 }))

  try {
    const value = await unwrap(action())

    if (refresh) await useAppStore.getState().load()

    return value
  } catch {
    return undefined
  } finally {
    useAppStore.setState((s) => ({ busy: Math.max(0, s.busy - 1) }))
  }
}
