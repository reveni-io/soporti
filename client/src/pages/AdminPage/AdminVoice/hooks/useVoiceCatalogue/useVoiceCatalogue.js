import { useEffect, useRef, useState } from 'react'
import { isUnauthorized, listVoices } from '../../../../../services/services.js'

const SEARCH_DELAY_MS = 300

function searchKeyOf(provider, query, language) {
  return JSON.stringify([provider, query.trim(), language])
}

function reportFailure(err, onLogout, setFailure) {
  if (isUnauthorized(err)) {
    onLogout?.()
    return
  }
  setFailure(err.message)
}

export function useVoiceCatalogue({ token, provider, onLogout }) {
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState('')
  const [voices, setVoices] = useState([])
  const [cursor, setCursor] = useState({ searchKey: null, value: null })
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(null)
  const [moreError, setMoreError] = useState(null)
  const moreRequest = useRef(null)
  const searchKey = searchKeyOf(provider, query, language)
  const nextCursor = cursor.searchKey === searchKey ? cursor.value : null

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(load, query ? SEARCH_DELAY_MS : 0)

    async function load() {
      moreRequest.current?.abort()
      setLoadingMore(false)
      setMoreError(null)
      setLoading(true)
      try {
        const page = await listVoices(token, { provider, query: query.trim(), language }, controller.signal)

        if (controller.signal.aborted) return

        setVoices(page.voices)
        setCursor({ searchKey: searchKeyOf(provider, query, language), value: page.nextCursor })
        setError(null)
        setLoading(false)
      } catch (err) {
        if (controller.signal.aborted) return

        setLoading(false)
        reportFailure(err, onLogout, setError)
      }
    }

    return () => {
      clearTimeout(timer)
      controller.abort()
      moreRequest.current?.abort()
    }
  }, [token, provider, query, language, onLogout])

  async function loadMore() {
    const controller = new AbortController()

    moreRequest.current = controller
    setLoadingMore(true)
    setMoreError(null)
    try {
      const page = await listVoices(
        token,
        { provider, query: query.trim(), language, cursor: nextCursor },
        controller.signal
      )

      if (controller.signal.aborted) return

      setVoices(current => [...current, ...page.voices])
      setCursor({ searchKey, value: page.nextCursor })
      setLoadingMore(false)
    } catch (err) {
      if (controller.signal.aborted) return

      setLoadingMore(false)
      reportFailure(err, onLogout, setMoreError)
    }
  }

  return {
    query,
    setQuery,
    language,
    setLanguage,
    voices,
    nextCursor,
    loading,
    loadingMore,
    error,
    moreError,
    loadMore,
  }
}
