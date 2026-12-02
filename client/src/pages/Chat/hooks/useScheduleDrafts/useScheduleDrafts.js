import { useEffect, useState } from 'react'

export function useScheduleDrafts() {
  const [drafts, setDrafts] = useState({})
  const hasUnsavedDrafts = Object.keys(drafts).length > 0

  useEffect(() => {
    if (!hasUnsavedDrafts) return

    function handleBeforeUnload(event) {
      event.preventDefault()
    }

    window.addEventListener('beforeunload', handleBeforeUnload)
    return () => window.removeEventListener('beforeunload', handleBeforeUnload)
  }, [hasUnsavedDrafts])

  function setDraft(key, draft) {
    setDrafts(current => ({ ...current, [key]: draft }))
  }

  function clearDraft(key) {
    setDrafts(current => {
      const next = { ...current }
      delete next[key]
      return next
    })
  }

  return { drafts, setDraft, clearDraft }
}
