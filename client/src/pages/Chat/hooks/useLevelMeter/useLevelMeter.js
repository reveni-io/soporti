import { useEffect } from 'react'

const LEVEL_PROPERTY = '--voice-level'
const SMOOTHING = 0.25
const LEVEL_DECIMALS = 3

export function useLevelMeter(elementRef, readLevel) {
  useEffect(() => {
    const element = elementRef.current
    if (!element) return

    let frame = 0
    let level = 0

    function tick() {
      level += (readLevel() - level) * SMOOTHING
      element.style.setProperty(LEVEL_PROPERTY, level.toFixed(LEVEL_DECIMALS))
      frame = requestAnimationFrame(tick)
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [elementRef, readLevel])
}
