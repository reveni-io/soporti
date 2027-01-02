import { useCallback } from 'react'
import { FLOW_QUIET_RUNS_POLL_MS, FLOW_RUN_RUNNING, FLOW_RUNS_POLL_MS } from '../../../../../constants.js'
import { listFlowRuns } from '../../../../../services/services.js'
import { usePolledResource } from '../../../../../hooks/usePolledResource/usePolledResource.js'

function watchesForNewRuns() {
  return true
}

function pollMsFor(data) {
  if (!data) return FLOW_RUNS_POLL_MS

  return data.runs.some(run => run.status === FLOW_RUN_RUNNING) ? FLOW_RUNS_POLL_MS : FLOW_QUIET_RUNS_POLL_MS
}

export function useFlowRuns(token, flowId, onLogout) {
  const fetchRuns = useCallback(authToken => listFlowRuns(authToken, flowId), [flowId])
  const { data, loading, error, reload } = usePolledResource(fetchRuns, {
    token,
    intervalMs: pollMsFor,
    shouldPoll: watchesForNewRuns,
    onLogout,
  })

  return { runs: data?.runs ?? [], graph: data?.graph ?? null, loading, error, reload }
}
