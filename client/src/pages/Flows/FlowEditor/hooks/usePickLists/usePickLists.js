import { useCallback, useEffect, useRef, useState } from 'react'
import { FLOW_BOT_FIELD, FLOW_GUARD_FIELD, FLOW_TEAM_FIELD, FLOW_VIEW_FIELD } from '../../../../../constants.js'
import {
  getBots,
  getShortcutTeams,
  getUsableGuards,
  getZendeskViews,
  isUnauthorized,
} from '../../../../../services/services.js'

const LOADERS = {
  [FLOW_VIEW_FIELD]: getZendeskViews,
  [FLOW_BOT_FIELD]: getBots,
  [FLOW_GUARD_FIELD]: getUsableGuards,
  [FLOW_TEAM_FIELD]: getShortcutTeams,
}

const LOADING = 'loading'
const LOADED = 'loaded'

export function usePickLists(token, onLogout) {
  const [lists, setLists] = useState({})
  const shownRef = useRef(new Set())
  const requestedRef = useRef(new Map())
  const isActiveRef = useRef(true)

  useEffect(() => {
    isActiveRef.current = true
    return () => {
      isActiveRef.current = false
    }
  }, [])

  const load = useCallback(
    async kind => {
      if (requestedRef.current.has(kind)) return

      requestedRef.current.set(kind, LOADING)
      try {
        const config = await LOADERS[kind](token)

        if (!isActiveRef.current) return

        requestedRef.current.set(kind, LOADED)
        setLists(prev => ({ ...prev, [kind]: { config, error: null } }))
      } catch (err) {
        if (isUnauthorized(err)) {
          onLogout?.()
          return
        }
        if (!isActiveRef.current) return

        requestedRef.current.delete(kind)
        setLists(prev => (prev[kind]?.config ? prev : { ...prev, [kind]: { config: null, error: err.message } }))
      }
    },
    [token, onLogout]
  )

  const show = useCallback(
    kind => {
      shownRef.current.add(kind)
      load(kind)

      return () => shownRef.current.delete(kind)
    },
    [load]
  )

  useEffect(() => {
    function handleFocus() {
      requestedRef.current.forEach((state, kind) => {
        if (state === LOADED) requestedRef.current.delete(kind)
      })
      shownRef.current.forEach(load)
    }

    window.addEventListener('focus', handleFocus)
    return () => window.removeEventListener('focus', handleFocus)
  }, [load])

  return { lists, show }
}
