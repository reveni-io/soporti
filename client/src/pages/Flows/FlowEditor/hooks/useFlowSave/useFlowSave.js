import { useCallback, useEffect, useRef, useState } from 'react'
import { FLOW_KEEPALIVE_MAX_BYTES, FLOW_SAVE_DELAY_MS } from '../../../../../constants.js'
import { isConflict, isUnauthorized, updateFlow } from '../../../../../services/services.js'
import { forgetUnsavedDraft, keepUnsavedDraft } from '../../unsaved-drafts.js'

const SAVED = { isSaving: false, error: null }
const SAVING = { isSaving: true, error: null }

const FORBIDDEN_STATUS = 403
const NOT_FOUND_STATUS = 404
const DROPPED_ON_CLOSE_STATUSES = [FORBIDDEN_STATUS, NOT_FOUND_STATUS]

function keepRefused({ savedRef, refusedRef }, { flowId, draft }) {
  return err => {
    if (!isConflict(err)) throw err

    savedRef.current = null
    refusedRef.current = { draft, error: err }
    forgetUnsavedDraft(flowId)

    throw err
  }
}

function settledStatus(serialized, { savedRef, refusedRef }) {
  if (serialized === savedRef.current) return SAVED
  if (serialized === refusedRef.current?.draft) return { isSaving: false, error: refusedRef.current.error.message }

  return null
}

async function writeUntilSaved(token, flowId, refs) {
  const { savedRef, pendingRef, refusedRef, savedAtRef, isBusyRef, isMountedRef, callbacksRef } = refs
  let written = null
  let isTurnedOff = false

  isBusyRef.current = true
  try {
    while (pendingRef.current !== savedRef.current) {
      const sent = pendingRef.current

      if (sent === refusedRef.current?.draft) throw refusedRef.current.error

      const response = await updateFlow(token, flowId, JSON.parse(sent)).catch(
        keepRefused(refs, { flowId, draft: sent })
      )

      savedRef.current = sent
      refusedRef.current = null
      savedAtRef.current = response.flow.savedAt
      written = response.flow
      isTurnedOff = isTurnedOff || Boolean(response.turnedOff)
    }

    forgetUnsavedDraft(flowId)
  } finally {
    isBusyRef.current = false

    if (written && isMountedRef.current) callbacksRef.current.onSaved?.(written, { isTurnedOff })
  }
}

function isKeptOnClose(err) {
  return !isConflict(err) && !DROPPED_ON_CLOSE_STATUSES.includes(err.status)
}

function keepUnsentDraft(flowId, { pendingRef, savedAtRef }) {
  keepUnsavedDraft(flowId, JSON.parse(pendingRef.current), savedAtRef.current)
}

function fitsKeepalive(body) {
  return new TextEncoder().encode(body).length <= FLOW_KEEPALIVE_MAX_BYTES
}

function saveBeforeLeaving(token, flowId, refs) {
  const { savedRef, pendingRef, refusedRef, savedAtRef, isMountedRef, callbacksRef } = refs
  const sent = pendingRef.current

  if (sent === savedRef.current || sent === refusedRef.current?.draft) return

  updateFlow(token, flowId, JSON.parse(sent), { keepalive: fitsKeepalive(sent) })
    .then(response => {
      savedRef.current = sent
      refusedRef.current = null
      savedAtRef.current = response.flow.savedAt

      if (!isMountedRef.current) return

      callbacksRef.current.onSaved?.(response.flow, { isTurnedOff: Boolean(response.turnedOff) })
    })
    .catch(err => {
      if (isUnauthorized(err)) callbacksRef.current.onLogout?.()
    })
}

export function useFlowSave({ token, flowId, draft, savedAt, isUnsaved = false, onSaved, onLogout }) {
  const [status, setStatus] = useState(SAVED)
  const serialized = JSON.stringify(draft)
  const savedRef = useRef(isUnsaved ? null : serialized)
  const pendingRef = useRef(serialized)
  const refusedRef = useRef(null)
  const savedAtRef = useRef(savedAt)
  const isBusyRef = useRef(false)
  const queueRef = useRef(Promise.resolve())
  const isMountedRef = useRef(true)
  const callbacksRef = useRef({ onSaved, onLogout })

  callbacksRef.current = { onSaved, onLogout }
  pendingRef.current = serialized

  const flush = useCallback(() => {
    const write = queueRef.current.then(async () => {
      await writeUntilSaved(token, flowId, {
        savedRef,
        pendingRef,
        refusedRef,
        savedAtRef,
        isBusyRef,
        isMountedRef,
        callbacksRef,
      })

      if (isMountedRef.current) setStatus(SAVED)
    })

    queueRef.current = write.catch(() => null)

    return write
  }, [token, flowId])

  useEffect(() => {
    const settled = isBusyRef.current ? null : settledStatus(serialized, { savedRef, refusedRef })

    if (settled) {
      setStatus(settled)
      return
    }

    let active = true

    setStatus(SAVING)

    const timer = setTimeout(async () => {
      try {
        await flush()
      } catch (err) {
        if (isUnauthorized(err)) {
          callbacksRef.current.onLogout?.()
          return
        }
        if (!isMountedRef.current || !active) return

        setStatus({ isSaving: false, error: err.message })
      }
    }, FLOW_SAVE_DELAY_MS)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [serialized, flush])

  useEffect(() => {
    function handlePageHide() {
      saveBeforeLeaving(token, flowId, { savedRef, pendingRef, refusedRef, savedAtRef, isMountedRef, callbacksRef })
    }

    window.addEventListener('pagehide', handlePageHide)

    return () => window.removeEventListener('pagehide', handlePageHide)
  }, [token, flowId])

  useEffect(() => {
    isMountedRef.current = true

    return () => {
      isMountedRef.current = false
      flush().catch(err => {
        if (isUnauthorized(err)) {
          callbacksRef.current.onLogout?.()
          return
        }

        if (isKeptOnClose(err)) keepUnsentDraft(flowId, { pendingRef, savedAtRef })
      })
    }
  }, [flush, flowId])

  return { ...status, flush }
}
