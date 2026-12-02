import { useEffect, useRef, useState } from 'react'
import { getScheduleRuns, isUnauthorized } from '../../../../services/services.js'

const NO_RUNS = []

export function useScheduleRuns(token, scheduleId, { reloadKey, onLogout }) {
  const [runs, setRuns] = useState(null)
  const [error, setError] = useState(null)
  const onLogoutRef = useRef(onLogout)
  onLogoutRef.current = onLogout

  useEffect(() => {
    if (!token) return

    let active = true
    async function load() {
      try {
        const data = await getScheduleRuns(token, scheduleId)
        if (!active) return
        setRuns(data.runs ?? NO_RUNS)
        setError(null)
      } catch (err) {
        if (!active) return
        if (isUnauthorized(err)) {
          onLogoutRef.current?.()
          return
        }
        setError(err.message)
      }
    }
    load()

    return () => {
      active = false
    }
  }, [token, scheduleId, reloadKey])

  return { runs: runs ?? NO_RUNS, loading: runs === null && error === null, error }
}
