import { getWrapped } from '../../../../services/services.js'
import { usePolledResource } from '../../../../hooks/usePolledResource/usePolledResource.js'

const NO_POLLING_MS = 0

function neverPoll() {
  return false
}

export function useWrapped(token, onLogout) {
  const { data, loading, error } = usePolledResource(getWrapped, {
    token,
    intervalMs: NO_POLLING_MS,
    shouldPoll: neverPoll,
    onLogout,
  })

  return { wrapped: data?.wrapped ?? null, loading, error }
}
