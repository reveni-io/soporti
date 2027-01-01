import { useEffect, useState } from 'react'

const TICK_MS = 30_000

export function useServerClock(offsetMs) {
  const [, setTicks] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setTicks(ticks => ticks + 1), TICK_MS)

    return () => clearInterval(timer)
  }, [])

  return { now: new Date(Date.now() + offsetMs) }
}
