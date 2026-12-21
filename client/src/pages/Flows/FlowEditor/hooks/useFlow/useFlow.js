import { useCallback } from 'react'
import { getFlow } from '../../../../../services/services.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'

function neverPoll() {
  return false
}

export function useFlow(token, flowId, onLogout) {
  const fetchFlow = useCallback(authToken => getFlow(authToken, flowId), [flowId])
  const { data, loading, error } = usePolledResource(fetchFlow, {
    token,
    intervalMs: 0,
    shouldPoll: neverPoll,
    onLogout,
  })

  return { flow: data?.flow ?? null, loading, error }
}
