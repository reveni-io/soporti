import { useCallback, useEffect, useRef, useState } from 'react'
import { isUnauthorized, updateFlow } from '../../../../../services/services.js'

const SAVE_DELAY_MS = 700
const SAVED = { isSaving: false, error: null }
const SAVING = { isSaving: true, error: null }

async function writeUntilSaved(token, flowId, { savedRef, pendingRef, busyRef }) {
  let flow = null

  busyRef.current = true
  try {
    while (pendingRef.current !== savedRef.current) {
      const sent = pendingRef.current
      const written = await updateFlow(token, flowId, JSON.parse(sent))

      savedRef.current = sent
      flow = written.flow
    }
  } finally {
    busyRef.current = false
  }

  return flow
}

export function useFlowSave({ token, flowId, draft, onSaved, onLogout }) {
  const [status, setStatus] = useState(SAVED)
  const serialized = JSON.stringify(draft)
  const savedRef = useRef(serialized)
  const pendingRef = useRef(serialized)
  const busyRef = useRef(false)
  const queueRef = useRef(Promise.resolve())
  const mountedRef = useRef(true)
  const callbacksRef = useRef({ onSaved, onLogout })
  callbacksRef.current = { onSaved, onLogout }
  pendingRef.current = serialized

  const flush = useCallback(() => {
    const write = queueRef.current.then(() => writeUntilSaved(token, flowId, { savedRef, pendingRef, busyRef }))

    queueRef.current = write.catch(() => null)
    return write
  }, [token, flowId])

  useEffect(() => {
    if (serialized === savedRef.current) {
      if (!busyRef.current) setStatus(SAVED)
      return
    }

    setStatus(SAVING)

    const timer = setTimeout(async () => {
      try {
        const flow = await flush()
        if (!mountedRef.current) return

        if (flow) callbacksRef.current.onSaved(flow)
        setStatus(SAVED)
      } catch (err) {
        if (!mountedRef.current) return
        if (isUnauthorized(err)) {
          callbacksRef.current.onLogout?.()
          return
        }

        setStatus({ isSaving: false, error: err.message })
      }
    }, SAVE_DELAY_MS)

    return () => clearTimeout(timer)
  }, [serialized, flush])

  useEffect(() => {
    mountedRef.current = true

    return () => {
      mountedRef.current = false
      flush().catch(err => {
        if (isUnauthorized(err)) callbacksRef.current.onLogout?.()
      })
    }
  }, [flush])

  return { ...status, flush }
}
