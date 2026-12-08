import { useEffect, useRef, useState } from 'react'
import { getVoiceAvatar, isUnauthorized } from '../../../../services/services.js'
import { initialFace, stepFace } from '../../VoiceMode/lip-sync.js'

export const AVATAR_STATUS = { LOADING: 'loading', READY: 'ready', FAILED: 'failed' }

function loadScene(canvas, glb) {
  return import('../../VoiceMode/VoiceAvatar/avatar-scene.js').then(module => module.createAvatarScene(canvas, glb))
}

function watchSize(canvas, scene) {
  const observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    if (width > 0 && height > 0) scene.resize(width, height)
  })
  observer.observe(canvas)

  return observer
}

export function useAvatarScene(canvasRef, { token, onLogout, version, readSpeech, isThinking }) {
  const [status, setStatus] = useState(AVATAR_STATUS.LOADING)
  const latestRef = useRef(null)
  latestRef.current = { readSpeech, isThinking, onLogout }

  useEffect(() => {
    const canvas = canvasRef.current
    if (!token || !version || !canvas) return

    let active = true
    let scene = null
    let observer = null
    let frame = 0

    function animate(face) {
      frame = requestAnimationFrame(now => {
        const { readSpeech: read, isThinking: thinking } = latestRef.current
        const step = stepFace(face, { now, levels: read(), isThinking: thinking })
        scene.update(step)
        scene.render()
        animate(step.face)
      })
    }

    async function load() {
      setStatus(AVATAR_STATUS.LOADING)
      try {
        const blob = await getVoiceAvatar(token)
        const loaded = await loadScene(canvas, await blob.arrayBuffer())
        if (!active) return loaded.dispose()

        scene = loaded
        observer = watchSize(canvas, scene)
        setStatus(AVATAR_STATUS.READY)
        animate(initialFace(performance.now()))
      } catch (err) {
        if (!active) return
        if (isUnauthorized(err)) return latestRef.current.onLogout?.()

        setStatus(AVATAR_STATUS.FAILED)
      }
    }

    load()
    return () => {
      active = false
      cancelAnimationFrame(frame)
      observer?.disconnect()
      scene?.dispose()
    }
  }, [canvasRef, token, version])

  return status
}
