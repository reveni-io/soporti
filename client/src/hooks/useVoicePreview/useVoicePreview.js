import { useEffect, useRef, useState } from 'react'
import { isUnauthorized } from '../../services/services.js'

function release(playback) {
  if (!playback) return

  playback.audio.pause()
  URL.revokeObjectURL(playback.url)
}

export function useVoicePreview({ load, onLogout }) {
  const [playingId, setPlayingId] = useState(null)
  const [loadingId, setLoadingId] = useState(null)
  const [failure, setFailure] = useState(null)
  const playback = useRef(null)
  const requested = useRef(null)

  useEffect(() => {
    return () => {
      requested.current = null
      release(playback.current)
    }
  }, [])

  function stop() {
    requested.current = null
    release(playback.current)
    playback.current = null
    setPlayingId(null)
    setLoadingId(null)
  }

  function play(id, blob) {
    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)

    playback.current = { audio, url }
    audio.addEventListener('ended', stop)
    setLoadingId(null)
    setPlayingId(id)
    audio.play().catch(err => {
      if (playback.current?.audio !== audio) return

      stop()
      setFailure({ id, message: err.message })
    })
  }

  function fail(id, err) {
    setLoadingId(null)

    if (isUnauthorized(err)) {
      onLogout?.()
      return
    }

    setFailure({ id, message: err.message })
  }

  async function toggle(id) {
    const isCurrent = playingId === id || loadingId === id

    stop()
    setFailure(null)

    if (isCurrent) return

    const request = { id }

    requested.current = request
    setLoadingId(id)
    try {
      const blob = await load(id)

      if (requested.current === request) play(id, blob)
    } catch (err) {
      if (requested.current === request) fail(id, err)
    }
  }

  return { playingId, loadingId, error: failure?.message ?? null, errorId: failure?.id ?? null, toggle }
}
