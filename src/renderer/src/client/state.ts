import { create } from 'zustand'

export const useConnection = create<{
  status: 'connecting' | 'connected' | 'disconnected' | 'expired'
  authenticated: boolean
  configured: boolean
  setStatus: (status: 'connecting' | 'connected' | 'disconnected' | 'expired') => void
}>((set) => ({
  status: 'connecting',
  authenticated: false,
  configured: true,
  setStatus: (status) => set({ status }),
}))

const refresh = new Set<() => void>()

export function onRefresh(callback: () => void): () => void {
  refresh.add(callback)

  return () => {
    refresh.delete(callback)
  }
}

export function refreshResources(): void {
  for (const callback of refresh) {
    callback()
  }
}
