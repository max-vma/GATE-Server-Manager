import { create } from 'zustand'

import type { LogLine, Metrics, Result, Snapshot } from '../../../shared/types'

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
export const useAppStore = create<AppStore>((set) => ({
  snapshot: null,
  logs: [],
  metrics: [],
  busy: 0,
  error: null,
  dirty: false,
  load: async () => {
    const result = await window.api.app.snapshot()

    if (result.ok)
      set({ snapshot: result.data, logs: result.data.logs, metrics: result.data.metrics })
    else set({ error: result.error })
  },
  setDirty: (dirty) => set({ dirty }),
  clearError: () => set({ error: null }),
  subscribe: () => {
    const off = [
      window.api.server.onStatusChange((server) =>
        set((s) => ({ snapshot: s.snapshot ? { ...s.snapshot, server } : null })),
      ),
      window.api.server.onLog((logs) => set((s) => ({ logs: [...s.logs, ...logs].slice(-5000) }))),
      window.api.installation.onProgress((progress) =>
        set((s) => ({ snapshot: s.snapshot ? { ...s.snapshot, progress } : null })),
      ),
      window.api.monitoring.onMetrics((metric) =>
        set((s) => ({ metrics: [...s.metrics, metric].slice(-180) })),
      ),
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
