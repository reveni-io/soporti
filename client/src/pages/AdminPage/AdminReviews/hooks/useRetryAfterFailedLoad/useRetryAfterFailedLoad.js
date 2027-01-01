import { useEffect } from 'react'

export function useRetryAfterFailedLoad({ hasData, error, reload, intervalMs }) {
  useEffect(() => {
    if (hasData || !error) return

    let active = true
    let timer = null

    async function retry() {
      await reload()
      if (active) timer = setTimeout(retry, intervalMs)
    }

    timer = setTimeout(retry, intervalMs)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [hasData, error, reload, intervalMs])
}
