import { useCallback, useEffect, useRef, useState } from 'react'
import { isUnauthorized } from '../../services/services.js'

export function usePolledResource(fetchResource, { token, intervalMs, shouldPoll, onLogout }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const onLogoutRef = useRef(onLogout)
  const isMountedRef = useRef(true)
  const requestsRef = useRef(0)
  const appliedRef = useRef(0)
  onLogoutRef.current = onLogout

  const isPolling = Boolean(token) && data !== null && shouldPoll(data)

  const refresh = useCallback(
    async isCurrent => {
      requestsRef.current += 1
      const request = requestsRef.current

      function takesOver() {
        if (!isCurrent() || request < appliedRef.current) return false

        appliedRef.current = request
        return true
      }

      try {
        const next = await fetchResource(token)
        if (!takesOver()) return
        setData(next)
        setError(null)
      } catch (err) {
        if (!takesOver()) return
        if (isUnauthorized(err)) {
          onLogoutRef.current?.()
          return
        }
        setError(err.message)
      } finally {
        if (isCurrent()) setLoading(false)
      }
    },
    [fetchResource, token]
  )

  useEffect(() => {
    isMountedRef.current = true

    return () => {
      isMountedRef.current = false
    }
  }, [])

  const replaceData = useCallback(update => {
    requestsRef.current += 1
    appliedRef.current = requestsRef.current
    setData(update)
  }, [])

  const reload = useCallback(async () => {
    if (!token) return

    await refresh(() => isMountedRef.current)
  }, [token, refresh])

  useEffect(() => {
    if (!token) return

    let active = true
    refresh(() => active)

    return () => {
      active = false
    }
  }, [token, refresh])

  useEffect(() => {
    if (!isPolling) return

    let active = true
    let timer = null

    async function poll() {
      await refresh(() => active)
      if (active) timer = setTimeout(poll, intervalMs)
    }

    timer = setTimeout(poll, intervalMs)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [isPolling, refresh, intervalMs])

  return { data, setData, replaceData, loading, error, reload }
}
