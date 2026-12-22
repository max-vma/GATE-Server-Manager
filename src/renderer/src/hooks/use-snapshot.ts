import type { Snapshot } from '../../../shared/types'
import { useAppStore } from '../stores/app'

export function useSnapshot(): Snapshot {
  const snapshot = useAppStore((s) => s.snapshot)

  if (!snapshot) throw new Error('Snapshot is not loaded yet.')

  return snapshot
}
