import { useEffect, useRef } from 'react'

const SAVE_SHORTCUT_KEY = 's'

function isSaveShortcut(event) {
  return (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === SAVE_SHORTCUT_KEY
}

export function useSaveShortcut(save) {
  const saveRef = useRef(save)
  saveRef.current = save

  useEffect(() => {
    function handleKeyDown(event) {
      if (!isSaveShortcut(event)) return

      event.preventDefault()
      saveRef.current()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])
}
