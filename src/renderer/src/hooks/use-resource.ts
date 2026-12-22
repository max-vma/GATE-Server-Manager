import { useCallback, useEffect, useState } from 'react'

import type { Result } from '../../../shared/types'
import { unwrap } from '../stores/app'

export function useResource<T>(fetcher: () => Promise<Result<T>>): {
  data: T | null
  loading: boolean
  reload: () => Promise<void>
} {
  const [data, setData] = useState<T | null>(null)
  const [loading, setLoading] = useState(true)
  const reload = useCallback(async () => {
    setLoading(true)

    try {
      setData(await unwrap(fetcher()))
    } catch {
      /* Error is shown centrally. */
    } finally {
      setLoading(false)
    }
  }, [fetcher])

  useEffect(() => {
    let active = true

    void fetcher().then((result) => {
      if (!active) return
      if (result.ok) setData(result.data)
      else void unwrap(Promise.resolve(result)).catch(() => {})
      setLoading(false)
    })

    return () => {
      active = false
    }
  }, [fetcher])

  return { data, loading, reload }
}
