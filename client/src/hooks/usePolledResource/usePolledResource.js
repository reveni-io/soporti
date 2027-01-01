import { useCallback, useEffect, useRef, useState } from 'react'
import { isUnauthorized } from '../../services/services.js'

const CLIENT_ERROR_MIN_STATUS = 400
const CLIENT_ERROR_END_STATUS = 500

function isWorthRetrying(err) {
  return !(err.status >= CLIENT_ERROR_MIN_STATUS && err.status < CLIENT_ERROR_END_STATUS)
}

export function usePolledResource(fetchResource, { token, intervalMs, shouldPoll, onLogout }) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [isRetrying, setIsRetrying] = useState(false)
  const onLogoutRef = useRef(onLogout)
  const isMountedRef = useRef(true)
  const requestsRef = useRef(0)
  const appliedRef = useRef(0)
  const latestRefreshRef = useRef(null)
  onLogoutRef.current = onLogout

  const delayMs = typeof intervalMs === 'function' ? intervalMs(data) : intervalMs
  const isPolling = Boolean(token) && (data === null ? isRetrying && delayMs > 0 : shouldPoll(data))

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
        setIsRetrying(isWorthRetrying(err))
      } finally {
        if (isCurrent()) setLoading(false)
      }
    },
    [fetchResource, token]
  )
  latestRefreshRef.current = refresh

  useEffect(() => {
    isMountedRef.current = true

    return () => {
      isMountedRef.current = false
    }
  }, [])

  function replaceData(update) {
    requestsRef.current += 1
    appliedRef.current = requestsRef.current
    setData(update)
  }

  const reload = useCallback(async () => {
    if (!token) return

    await refresh(() => isMountedRef.current && latestRefreshRef.current === refresh)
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
      if (active) timer = setTimeout(poll, delayMs)
    }

    timer = setTimeout(poll, delayMs)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [isPolling, refresh, delayMs])

  return { data, setData, replaceData, loading, error, reload }
}
