import { listFlowAsks } from '../../services/services.js'
import { usePolledResource } from '../usePolledResource/usePolledResource.js'

const POLL_MS = 60_000

function always() {
  return true
}

export function useFlowAsks(token, onLogout) {
  const { data, loading, error, reload } = usePolledResource(listFlowAsks, {
    token,
    intervalMs: POLL_MS,
    shouldPoll: always,
    onLogout,
  })

  return { asks: data?.asks ?? [], loading, error, reload }
}
