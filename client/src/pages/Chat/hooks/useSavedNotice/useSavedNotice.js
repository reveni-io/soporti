import { useEffect, useState } from 'react'

const SAVED_NOTICE_MS = 3_000

export function useSavedNotice() {
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    if (!isVisible) return

    const timer = setTimeout(() => setIsVisible(false), SAVED_NOTICE_MS)
    return () => clearTimeout(timer)
  }, [isVisible])

  function show() {
    setIsVisible(true)
  }

  return { isVisible, show }
}
