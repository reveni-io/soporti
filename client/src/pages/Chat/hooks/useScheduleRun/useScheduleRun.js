import { useEffect, useRef, useState } from 'react'
import { getScheduleRun, isUnauthorized } from '../../../../services/services.js'

export function useScheduleRun(token, scheduleId, runId, onLogout) {
  const [messages, setMessages] = useState(null)
  const [error, setError] = useState(null)
  const onLogoutRef = useRef(onLogout)
  onLogoutRef.current = onLogout

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const data = await getScheduleRun(token, scheduleId, runId)
        if (!active) return
        setMessages(data.messages)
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
  }, [token, scheduleId, runId])

  return { messages: messages ?? [], loading: messages === null && error === null, error }
}
