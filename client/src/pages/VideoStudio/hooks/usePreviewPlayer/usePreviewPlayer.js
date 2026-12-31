import { useEffect, useRef, useState } from 'react'
import { VIDEO_PREVIEW_SOURCE } from '../../../../constants.js'

const INITIAL_STATE = { time: 0, playing: false }

function readState(event, frame) {
  const data = event.data

  if (!frame || event.source !== frame.contentWindow) return null
  if (data?.source !== VIDEO_PREVIEW_SOURCE || data.type !== 'state' || !Number.isFinite(data.time)) return null

  return { time: data.time, playing: Boolean(data.playing) }
}

export function usePreviewPlayer() {
  const frameRef = useRef(null)
  const [state, setState] = useState(INITIAL_STATE)

  useEffect(() => {
    function handleMessage(event) {
      const next = readState(event, frameRef.current)

      if (next) setState(next)
    }

    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [])

  function send(command) {
    frameRef.current?.contentWindow?.postMessage({ source: VIDEO_PREVIEW_SOURCE, ...command }, '*')
  }

  return {
    frameRef,
    time: state.time,
    playing: state.playing,
    seek: time => send({ type: 'seek', time }),
    pause: () => send({ type: 'pause' }),
  }
}
