import { useEffect, useState } from 'react'

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'
const DEFAULT_DURATION_MS = 1600
const EXPO_RATE = 10
const EXPO_BASE = 2

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.(REDUCED_MOTION_QUERY)?.matches)
}

function easeOutExpo(progress) {
  return progress === 1 ? 1 : 1 - EXPO_BASE ** (-EXPO_RATE * progress)
}

export function useRollingNumber(value, { delayMs = 0, durationMs = DEFAULT_DURATION_MS } = {}) {
  const [current, setCurrent] = useState(() => (prefersReducedMotion() ? value : 0))

  useEffect(() => {
    if (prefersReducedMotion()) return

    let frameId = 0
    const startsAt = performance.now() + delayMs

    function tick(now) {
      const progress = Math.min(1, Math.max(0, (now - startsAt) / durationMs))
      setCurrent(value * easeOutExpo(progress))
      if (progress < 1) frameId = requestAnimationFrame(tick)
    }

    frameId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frameId)
  }, [value, delayMs, durationMs])

  return prefersReducedMotion() ? value : current
}
