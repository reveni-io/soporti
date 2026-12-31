import { useEffect, useRef, useState } from 'react'
import { VIDEO_PREVIEW_MESSAGES, VIDEO_PREVIEW_SOURCE } from '../../../../constants.js'

const INITIAL_STATE = { time: 0, playing: false }

function readState(event, frame) {
  const data = event.data

  if (!frame || event.source !== frame.contentWindow) return null
  if (data?.source !== VIDEO_PREVIEW_SOURCE || data.type !== VIDEO_PREVIEW_MESSAGES.STATE) return null
  if (!Number.isFinite(data.time)) return null

  return { time: data.time, playing: Boolean(data.playing) }
}

export function usePreviewPlayer() {
  const frameRef = useRef(null)
  const pausedRef = useRef(null)
  const [state, setState] = useState(INITIAL_STATE)

  useEffect(() => {
    function handleMessage(event) {
      const next = readState(event, frameRef.current)

      if (!next) return

      setState(next)

      if (next.playing || !pausedRef.current) return

      pausedRef.current(next.time)
      pausedRef.current = null
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [])

  function send(command) {
    frameRef.current?.contentWindow?.postMessage({ source: VIDEO_PREVIEW_SOURCE, ...command }, '*')
  }

  function pause() {
    if (!state.playing) return Promise.resolve(state.time)

    return new Promise(resolve => {
      pausedRef.current = resolve
      send({ type: VIDEO_PREVIEW_MESSAGES.PAUSE })
    })
  }

  return {
    frameRef,
    time: state.time,
    playing: state.playing,
    seek: time => send({ type: VIDEO_PREVIEW_MESSAGES.SEEK, time }),
    pause,
  }
}
