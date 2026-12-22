import { useEffect } from 'react'

import { useAppStore } from '../stores/app'

export function useDirty(dirty: boolean): void {
  useEffect(() => {
    useAppStore.getState().setDirty(dirty)

    const beforeUnload = (event: BeforeUnloadEvent): void => {
      if (dirty) event.preventDefault()
    }

    window.addEventListener('beforeunload', beforeUnload)

    return () => {
      useAppStore.getState().setDirty(false)
      window.removeEventListener('beforeunload', beforeUnload)
    }
  }, [dirty])
}
