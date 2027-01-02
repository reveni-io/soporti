import { useCallback, useEffect, useRef, useState } from 'react'
import { getReviewAttention, isUnauthorized } from '../../../../services/services.js'

export function useAttentionCount({ token, onLogout, reloadKey }) {
  const [count, setCount] = useState(null)
  const latestRef = useRef(0)

  useEffect(() => {
    if (!token) return

    let active = true
    latestRef.current += 1
    const request = latestRef.current

    function isCurrent() {
      return active && request === latestRef.current
    }

    async function load() {
      try {
        const data = await getReviewAttention(token)
        if (isCurrent()) setCount(data.count)
      } catch (err) {
        if (active && isUnauthorized(err)) onLogout?.()
        if (isCurrent()) setCount(null)
      }
    }
    load()

    return () => {
      active = false
    }
  }, [token, onLogout, reloadKey])

  const report = useCallback(next => {
    latestRef.current += 1
    setCount(next)
  }, [])

  return { count, report }
}
