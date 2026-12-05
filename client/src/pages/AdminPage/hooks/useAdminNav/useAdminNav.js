import { useEffect, useRef, useState } from 'react'
import { searchSections } from '../../navigation.js'

const SEARCH_SHORTCUT_KEY = 'k'

export function useAdminNav() {
  const [query, setQuery] = useState('')
  const [collapsedGroups, setCollapsedGroups] = useState([])
  const searchRef = useRef(null)

  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key.toLowerCase() !== SEARCH_SHORTCUT_KEY || !(event.metaKey || event.ctrlKey)) return

      event.preventDefault()
      searchRef.current?.focus()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  function isGroupOpen(groupId) {
    return !collapsedGroups.includes(groupId)
  }

  function toggleGroup(groupId) {
    setCollapsedGroups(groups => {
      if (groups.includes(groupId)) return groups.filter(id => id !== groupId)
      return [...groups, groupId]
    })
  }

  function clearQuery() {
    setQuery('')
  }

  const results = query.trim() ? searchSections(query) : null

  return { query, setQuery, clearQuery, results, searchRef, isGroupOpen, toggleGroup }
}
