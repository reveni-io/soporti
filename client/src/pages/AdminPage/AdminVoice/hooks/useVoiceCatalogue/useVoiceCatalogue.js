import { useEffect, useState } from 'react'
import { isUnauthorized, listVoices } from '../../../../../services/services.js'

const SEARCH_DELAY_MS = 300

export function useVoiceCatalogue({ token, provider, onLogout }) {
  const [query, setQuery] = useState('')
  const [language, setLanguage] = useState('')
  const [voices, setVoices] = useState([])
  const [nextCursor, setNextCursor] = useState(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState(null)

  function fail(err) {
    if (isUnauthorized(err)) {
      onLogout?.()
      return
    }
    setError(err.message)
  }

  useEffect(() => {
    const controller = new AbortController()
    const timer = setTimeout(load, query ? SEARCH_DELAY_MS : 0)

    async function load() {
      setLoading(true)
      try {
        const page = await listVoices(token, { provider, query: query.trim(), language }, controller.signal)
        if (controller.signal.aborted) return
        setVoices(page.voices)
        setNextCursor(page.nextCursor)
        setError(null)
        setLoading(false)
      } catch (err) {
        if (controller.signal.aborted) return
        setLoading(false)
        if (isUnauthorized(err)) {
          onLogout?.()
          return
        }
        setError(err.message)
      }
    }

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [token, provider, query, language, onLogout])

  async function loadMore() {
    setLoadingMore(true)
    try {
      const page = await listVoices(token, { provider, query: query.trim(), language, cursor: nextCursor })
      setVoices(current => [...current, ...page.voices])
      setNextCursor(page.nextCursor)
    } catch (err) {
      fail(err)
    } finally {
      setLoadingMore(false)
    }
  }

  return { query, setQuery, language, setLanguage, voices, nextCursor, loading, loadingMore, error, loadMore }
}
