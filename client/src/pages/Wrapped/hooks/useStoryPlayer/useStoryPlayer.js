import { useState } from 'react'

const FORWARD = 'forward'
const BACKWARD = 'backward'

export function useStoryPlayer(count) {
  const [position, setPosition] = useState({ index: 0, previousIndex: null, direction: FORWARD, cycle: 0 })
  const [isStarted, setIsStarted] = useState(false)
  const [isPaused, setIsPaused] = useState(false)
  const [isFinished, setIsFinished] = useState(false)
  const lastIndex = count - 1

  function goTo(target) {
    const index = Math.min(lastIndex, Math.max(0, target))

    setPosition(current => ({
      index,
      previousIndex: index === current.index ? null : current.index,
      direction: index < current.index ? BACKWARD : FORWARD,
      cycle: current.cycle + 1,
    }))
    setIsStarted(true)
    setIsPaused(false)
    setIsFinished(false)
  }

  function next() {
    if (position.index === lastIndex) {
      setIsFinished(true)
      return
    }

    goTo(position.index + 1)
  }

  function settle() {
    setPosition(current => ({ ...current, previousIndex: null }))
  }

  return {
    ...position,
    isStarted,
    isPaused,
    isFinished,
    isRunning: isStarted && !isPaused && !isFinished,
    start: () => setIsStarted(true),
    next,
    prev: () => goTo(position.index - 1),
    restart: () => goTo(0),
    settle,
    togglePaused: () => setIsPaused(paused => !paused),
  }
}
