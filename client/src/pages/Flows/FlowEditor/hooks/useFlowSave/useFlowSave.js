import { useEffect, useRef, useState } from 'react'
import { isUnauthorized, updateFlow } from '../../../../../services/services.js'

const SAVE_DELAY_MS = 700
const SAVED = { isSaving: false, error: null }
const SAVING = { isSaving: true, error: null }

export function useFlowSave({ token, flowId, draft, onSaved, onLogout }) {
  const [status, setStatus] = useState(SAVED)
  const serialized = JSON.stringify(draft)
  const savedRef = useRef(serialized)
  const pendingRef = useRef(serialized)
  const callbacksRef = useRef({ onSaved, onLogout })
  callbacksRef.current = { onSaved, onLogout }
  pendingRef.current = serialized

  useEffect(() => {
    if (serialized === savedRef.current) return

    let active = true
    setStatus(SAVING)

    const timer = setTimeout(async () => {
      try {
        const { flow } = await updateFlow(token, flowId, JSON.parse(serialized))
        savedRef.current = serialized
        if (!active) return

        callbacksRef.current.onSaved(flow)
        setStatus(SAVED)
      } catch (err) {
        if (!active) return
        if (isUnauthorized(err)) {
          callbacksRef.current.onLogout?.()
          return
        }

        setStatus({ isSaving: false, error: err.message })
      }
    }, SAVE_DELAY_MS)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [serialized, token, flowId])

  useEffect(() => {
    return () => {
      if (pendingRef.current === savedRef.current) return

      updateFlow(token, flowId, JSON.parse(pendingRef.current)).catch(() => {})
    }
  }, [token, flowId])

  return status
}
