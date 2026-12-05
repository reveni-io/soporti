import { useEffect, useRef, useState } from 'react'
import { createWrappedMusic } from '../../wrapped-music.js'

export function useWrappedMusic() {
  const musicRef = useRef(null)
  const [isMuted, setIsMuted] = useState(false)

  useEffect(() => {
    return () => musicRef.current?.stop()
  }, [])

  function start() {
    musicRef.current ??= createWrappedMusic()
    musicRef.current.setMuted(isMuted)
    musicRef.current.start()
  }

  function toggleMuted() {
    const nextMuted = !isMuted
    setIsMuted(nextMuted)
    musicRef.current?.setMuted(nextMuted)
  }

  return { isMuted, start, toggleMuted }
}
