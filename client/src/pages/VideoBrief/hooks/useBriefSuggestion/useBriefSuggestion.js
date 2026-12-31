import { useEffect, useRef, useState } from 'react'
import { isUnauthorized, suggestVideoBrief } from '../../../../services/services.js'

const TYPING_PAUSE_MS = 800

export function useBriefSuggestion({ token, onLogout, onSuggestion }) {
  const [isPending, setIsPending] = useState(false)
  const timerRef = useRef(null)
  const requestRef = useRef(null)
  const ideaRef = useRef('')
  const latestRef = useRef(null)

  useEffect(() => {
    return () => {
      clearTimeout(timerRef.current)
      requestRef.current?.controller.abort()
    }
  }, [])

  async function fetchSuggestion(idea, signal) {
    try {
      const data = await suggestVideoBrief(token, idea, signal)

      return data.suggestion ?? null
    } catch (err) {
      if (isUnauthorized(err)) onLogout?.()

      return null
    }
  }

  function start() {
    timerRef.current = null

    const controller = new AbortController()

    const promise = fetchSuggestion(ideaRef.current, controller.signal).then(suggestion => {
      if (controller.signal.aborted) return latestRef.current

      requestRef.current = null
      latestRef.current = suggestion
      setIsPending(false)
      onSuggestion(suggestion)

      return suggestion
    })

    requestRef.current = { controller, promise }

    return promise
  }

  function cancel() {
    clearTimeout(timerRef.current)
    timerRef.current = null
    requestRef.current?.controller.abort()
    requestRef.current = null
  }

  function request(idea, { isImmediate = false } = {}) {
    cancel()
    ideaRef.current = idea.trim()
    latestRef.current = null

    if (!ideaRef.current) {
      setIsPending(false)
      onSuggestion(null)
      return
    }

    setIsPending(true)

    if (isImmediate) {
      start()
      return
    }

    timerRef.current = setTimeout(start, TYPING_PAUSE_MS)
  }

  function settle() {
    if (timerRef.current) {
      clearTimeout(timerRef.current)

      return start()
    }

    if (requestRef.current) return requestRef.current.promise

    return Promise.resolve(latestRef.current)
  }

  return { isPending, request, settle }
}
