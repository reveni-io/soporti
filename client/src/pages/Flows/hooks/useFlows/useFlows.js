import { listFlows } from '../../../../services/services.js'
import { usePolledResource } from '../../../../hooks/usePolledResource/usePolledResource.js'

const NO_FLOWS = []

function neverPoll() {
  return false
}

export function useFlows(token, onLogout) {
  const { data, loading, error } = usePolledResource(listFlows, {
    token,
    intervalMs: 0,
    shouldPoll: neverPoll,
    onLogout,
  })

  return { flows: data?.flows ?? NO_FLOWS, loading, error }
}
