import { useEffect, useRef } from 'react'

const KEY_ACTIONS = {
  ArrowRight: 'onNext',
  ArrowLeft: 'onPrev',
  ' ': 'onTogglePause',
  Escape: 'onClose',
}
const SPACE = ' '
const CLICKABLE_SELECTOR = 'button, a, input, textarea, select'

function isClickOnControl(event) {
  return event.key === SPACE && Boolean(event.target.closest?.(CLICKABLE_SELECTOR))
}

export function useStoryKeys(handlers) {
  const handlersRef = useRef(handlers)
  handlersRef.current = handlers

  useEffect(() => {
    function handleKeyDown(event) {
      const action = KEY_ACTIONS[event.key]
      if (!action || isClickOnControl(event)) return

      event.preventDefault()
      handlersRef.current[action]?.()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
