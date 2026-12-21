import { useCallback } from 'react'
import { listFlowRuns } from '../../../../../services/services.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'

const POLL_MS = 3000

function hasRunningRun(data) {
  return data.runs.some(run => run.status === 'running')
}

export function useFlowRuns(token, flowId, onLogout) {
  const fetchRuns = useCallback(authToken => listFlowRuns(authToken, flowId), [flowId])
  const { data, loading, error, reload } = usePolledResource(fetchRuns, {
    token,
    intervalMs: POLL_MS,
    shouldPoll: hasRunningRun,
    onLogout,
  })

  return { runs: data?.runs ?? [], loading, error, reload }
}
