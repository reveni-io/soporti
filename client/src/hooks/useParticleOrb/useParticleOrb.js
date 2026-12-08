import { useEffect, useRef } from 'react'
import {
  createOrbScene,
  drawOrb,
  initialOrbMotion,
  resizeOrbScene,
  stepOrbMotion,
} from '../../common/VoiceOrb/particle-orb.js'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const MS_PER_SECOND = 1000

function watchVisibility(element, onChange) {
  if (typeof IntersectionObserver === 'undefined') {
    onChange(true)
    return null
  }

  const observer = new IntersectionObserver(([entry]) => onChange(entry.isIntersecting))
  observer.observe(element)
  return observer
}

export function useParticleOrb(canvasRef, { isThinking, readLevel }) {
  const latestRef = useRef(null)
  latestRef.current = { isThinking, readLevel }

  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!ctx) return

    const isStill = Boolean(window.matchMedia?.(REDUCED_MOTION_QUERY).matches)
    let scene = createOrbScene(canvas)
    let motion = initialOrbMotion()
    let frame = 0
    let last = 0

    function tick(now) {
      const { isThinking: thinking, readLevel: read } = latestRef.current
      const seconds = (now - last) / MS_PER_SECOND
      motion = stepOrbMotion(motion, { seconds, level: read?.() ?? 0, isThinking: Boolean(thinking) })
      last = now
      drawOrb(ctx, scene, motion)
      frame = requestAnimationFrame(tick)
    }

    function setRunning(isVisible) {
      cancelAnimationFrame(frame)
      if (!isVisible || isStill) return

      last = performance.now()
      frame = requestAnimationFrame(tick)
    }

    const resizer = new ResizeObserver(() => {
      scene = resizeOrbScene(canvas, scene)
      drawOrb(ctx, scene, motion)
    })
    resizer.observe(canvas)
    const visibility = watchVisibility(canvas, setRunning)

    return () => {
      cancelAnimationFrame(frame)
      resizer.disconnect()
      visibility?.disconnect()
    }
  }, [canvasRef])
}
