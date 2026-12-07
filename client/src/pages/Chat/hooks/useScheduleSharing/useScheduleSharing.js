import { useEffect, useRef, useState } from 'react'
import { useSaveField } from '../../../../hooks/useSaveField/useSaveField.js'
import { getScheduleSharing, isUnauthorized, setScheduleSharing } from '../../../../services/services.js'

const NOBODY = []

function hasSameIds(ids, otherIds) {
  return ids.length === otherIds.length && ids.every(id => otherIds.includes(id))
}

export function useScheduleSharing({ token, scheduleId, onLogout }) {
  const [sharing, setSharing] = useState(null)
  const [selectedIds, setSelectedIds] = useState(NOBODY)
  const [error, setError] = useState(null)
  const action = useSaveField(onLogout)
  const onLogoutRef = useRef(onLogout)
  onLogoutRef.current = onLogout

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const data = await getScheduleSharing(token, scheduleId)
        if (!active) return
        setSharing(data)
        setSelectedIds(data.sharedWith)
      } catch (err) {
        if (!active) return
        if (isUnauthorized(err)) {
          onLogoutRef.current?.()
          return
        }
        setError(err.message)
      }
    }
    load()

    return () => {
      active = false
    }
  }, [token, scheduleId])

  function toggle(id) {
    setSelectedIds(current => {
      if (current.includes(id)) return current.filter(selectedId => selectedId !== id)
      return [...current, id]
    })
  }

  function save() {
    return action.save(() => setScheduleSharing(token, scheduleId, selectedIds))
  }

  return {
    people: sharing?.people ?? NOBODY,
    selectedIds,
    loading: sharing === null && error === null,
    error,
    isChanged: !hasSameIds(selectedIds, sharing?.sharedWith ?? NOBODY),
    saving: action.saving,
    saveError: action.error,
    toggle,
    save,
  }
}
