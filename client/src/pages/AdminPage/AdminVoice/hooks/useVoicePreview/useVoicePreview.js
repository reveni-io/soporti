import { useEffect, useRef, useState } from 'react'
import { getVoicePreview, isUnauthorized } from '../../../../../services/services.js'

function release(playback) {
  if (!playback) return

  playback.audio.pause()
  URL.revokeObjectURL(playback.url)
}

export function useVoicePreview({ token, provider, onLogout }) {
  const [playingId, setPlayingId] = useState(null)
  const [loadingId, setLoadingId] = useState(null)
  const [error, setError] = useState(null)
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

  function play(voiceId, blob) {
    const url = URL.createObjectURL(blob)
    const audio = new Audio(url)

    playback.current = { audio, url }
    audio.addEventListener('ended', stop)
    setLoadingId(null)
    setPlayingId(voiceId)
    audio.play().catch(err => {
      if (playback.current?.audio !== audio) return

      stop()
      setError(err.message)
    })
  }

  function fail(err) {
    setLoadingId(null)

    if (isUnauthorized(err)) {
      onLogout?.()
      return
    }
    setError(err.message)
  }

  async function toggle(voiceId) {
    const isCurrent = playingId === voiceId || loadingId === voiceId

    stop()
    setError(null)

    if (isCurrent) return

    const request = { voiceId }

    requested.current = request
    setLoadingId(voiceId)
    try {
      const blob = await getVoicePreview(token, { provider, voiceId })

      if (requested.current === request) play(voiceId, blob)
    } catch (err) {
      if (requested.current === request) fail(err)
    }
  }

  return { playingId, loadingId, error, toggle }
}
