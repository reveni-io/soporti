import { useEffect, useRef, useState } from 'react'
import { isUnauthorized, suggestVideoBrief } from '../../../../services/services.js'

const TYPING_PAUSE_MS = 800

function toAnswer(data) {
  return { suggestion: data.suggestion ?? null, source: data.source ?? null, sourceError: data.sourceError ?? null }
}

export function useBriefSuggestion({ token, onLogout, onAnswer }) {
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

  async function fetchAnswer(idea, signal) {
    try {
      return toAnswer(await suggestVideoBrief(token, idea, signal))
    } catch (err) {
      if (isUnauthorized(err)) onLogout?.()

      return null
    }
  }

  function start() {
    timerRef.current = null

    const controller = new AbortController()

    const promise = fetchAnswer(ideaRef.current, controller.signal).then(answer => {
      if (controller.signal.aborted) return latestRef.current

      requestRef.current = null
      latestRef.current = answer
      setIsPending(false)
      onAnswer(answer)

      return answer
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
      onAnswer(null)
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
