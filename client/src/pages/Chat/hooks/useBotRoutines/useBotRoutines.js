import { useCallback } from 'react'
import { usePolledResource } from '../../../../hooks/usePolledResource/usePolledResource.js'
import { getBotRoutines } from '../../../../services/services.js'

const RUNNING_POLL_INTERVAL_MS = 4_000
const NO_ROUTINES = []

function hasRunningRoutine(data) {
  return (data.routines ?? NO_ROUTINES).some(routine => routine.running)
}

export function useBotRoutines(token, botId, onLogout) {
  const fetchRoutines = useCallback(currentToken => getBotRoutines(currentToken, botId), [botId])
  const { data, loading, error, reload } = usePolledResource(fetchRoutines, {
    token,
    intervalMs: RUNNING_POLL_INTERVAL_MS,
    shouldPoll: hasRunningRoutine,
    onLogout,
  })

  return { routines: data?.routines ?? NO_ROUTINES, loading, error, reload }
}
