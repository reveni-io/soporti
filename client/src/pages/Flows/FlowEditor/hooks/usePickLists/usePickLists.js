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

export function usePickLists(token, onLogout) {
  const [lists, setLists] = useState({})
  const requestedRef = useRef(new Set())

  useEffect(() => {
    function forgetLoaded() {
      requestedRef.current.clear()
    }

    window.addEventListener('focus', forgetLoaded)
    return () => window.removeEventListener('focus', forgetLoaded)
  }, [])

  const load = useCallback(
    async kind => {
      if (requestedRef.current.has(kind)) return

      requestedRef.current.add(kind)
      try {
        const config = await LOADERS[kind](token)

        setLists(prev => ({ ...prev, [kind]: { config, error: null } }))
      } catch (err) {
        if (isUnauthorized(err)) {
          onLogout?.()
          return
        }

        requestedRef.current.delete(kind)
        setLists(prev => ({ ...prev, [kind]: { config: null, error: err.message } }))
      }
    },
    [token, onLogout]
  )

  return { lists, load }
}
