import { useCallback, useEffect, useState } from 'react'

import type { Result } from '../../../shared/types'
import { unwrap } from '../stores/app'

export function useResource<T>(
  fetcher: () => Promise<Result<T>>,
  refreshMs = 0,
): {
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

    const fetch = (): void => {
      void fetcher().then((result) => {
        if (!active) return
        if (result.ok) setData(result.data)
        else void unwrap(Promise.resolve(result)).catch(() => {})
        setLoading(false)
      })
    }

    fetch()
    const timer = refreshMs > 0 ? setInterval(fetch, refreshMs) : undefined

    return () => {
      active = false
      clearInterval(timer)
    }
  }, [fetcher, refreshMs])

  return { data, loading, reload }
}
