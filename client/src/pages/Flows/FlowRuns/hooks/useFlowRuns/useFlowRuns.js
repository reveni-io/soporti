import { useCallback } from 'react'
import { FLOW_LIVE_RUN_STATUSES } from '../../../../../constants.js'
import { listFlowRuns } from '../../../../../services/services.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'

const POLL_MS = 3000

function hasLiveRun(data) {
  return data.runs.some(run => FLOW_LIVE_RUN_STATUSES.has(run.status))
}

export function useFlowRuns(token, flowId, onLogout) {
  const fetchRuns = useCallback(authToken => listFlowRuns(authToken, flowId), [flowId])
  const { data, loading, error, reload } = usePolledResource(fetchRuns, {
    token,
    intervalMs: POLL_MS,
    shouldPoll: hasLiveRun,
    onLogout,
  })

  return { runs: data?.runs ?? [], graph: data?.graph ?? null, loading, error, reload }
}
