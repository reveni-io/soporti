import { useEffect, useState } from 'react'

const LIVE_TICK_MS = 1000
const IDLE_TICK_MS = 30_000

export function useServerClock(offsetMs, { isLive }) {
  const [, setTicks] = useState(0)

  useEffect(() => {
    const timer = setInterval(() => setTicks(ticks => ticks + 1), isLive ? LIVE_TICK_MS : IDLE_TICK_MS)

    return () => clearInterval(timer)
  }, [isLive])

  return { now: new Date(Date.now() + offsetMs) }
}
